<?php
/**
 * Minimal JSON Schema validator.
 *
 * @package Vastcr
 */

namespace Vastcr\Services;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Validates decoded JSON against the subset of JSON Schema (2020-12) that the
 * engine's generated document schema uses: type, properties, required,
 * additionalProperties, propertyNames, items, minItems/maxItems, enum, const,
 * minimum/maximum/exclusiveMinimum, minLength/maxLength, pattern, anyOf, oneOf,
 * $ref (local #/$defs/...). No external dependency, no remote references.
 */
class SchemaValidator {

	/**
	 * Root schema.
	 *
	 * @var array<string,mixed>
	 */
	private array $root;

	/**
	 * Collected errors.
	 *
	 * @var string[]
	 */
	private array $errors = array();

	/**
	 * Constructor.
	 *
	 * @param array<string,mixed> $schema Decoded schema.
	 */
	public function __construct( array $schema ) {
		$this->root = $schema;
	}

	/**
	 * Validates a value.
	 *
	 * @param mixed $data Decoded JSON (assoc arrays).
	 * @return string[] Errors (empty when valid).
	 */
	public function validate( $data ): array {
		$this->errors = array();
		$this->check( $data, $this->root, '' );
		return array_slice( $this->errors, 0, 25 );
	}

	/**
	 * Recursive check.
	 *
	 * @param mixed               $value  Value.
	 * @param array<string,mixed> $schema Schema node.
	 * @param string              $path   JSON pointer-ish path.
	 * @param int                 $depth  Recursion guard.
	 */
	private function check( $value, array $schema, string $path, int $depth = 0 ): bool {
		if ( $depth > 64 ) {
			$this->errors[] = "$path: nesting too deep";
			return false;
		}
		if ( isset( $schema['$ref'] ) ) {
			$target = $this->resolve( (string) $schema['$ref'] );
			if ( null === $target ) {
				$this->errors[] = "$path: unresolvable schema reference";
				return false;
			}
			return $this->check( $value, $target, $path, $depth + 1 );
		}
		if ( isset( $schema['anyOf'] ) || isset( $schema['oneOf'] ) ) {
			$options = $schema['anyOf'] ?? $schema['oneOf'];
			$saved   = $this->errors;
			foreach ( $options as $option ) {
				$this->errors = array();
				if ( $this->check( $value, $option, $path, $depth + 1 ) ) {
					$this->errors = $saved;
					return true;
				}
			}
			$this->errors   = $saved;
			$this->errors[] = "$path: does not match any allowed shape";
			return false;
		}

		$ok = true;
		if ( array_key_exists( 'const', $schema ) && $value !== $schema['const'] ) {
			$this->errors[] = "$path: must be " . wp_json_encode( $schema['const'] );
			return false;
		}
		if ( isset( $schema['enum'] ) && ! in_array( $value, $schema['enum'], true ) ) {
			$this->errors[] = "$path: invalid value";
			return false;
		}
		if ( isset( $schema['type'] ) && ! $this->type_matches( $value, $schema['type'] ) ) {
			$this->errors[] = "$path: wrong type";
			return false;
		}

		if ( is_string( $value ) ) {
			$len = mb_strlen( $value );
			if ( isset( $schema['minLength'] ) && $len < $schema['minLength'] ) {
				$this->errors[] = "$path: too short";
				$ok             = false;
			}
			if ( isset( $schema['maxLength'] ) && $len > $schema['maxLength'] ) {
				$this->errors[] = "$path: too long";
				$ok             = false;
			}
			if ( isset( $schema['pattern'] ) && ! $this->pattern_matches( (string) $schema['pattern'], $value ) ) {
				$this->errors[] = "$path: invalid format";
				$ok             = false;
			}
		}
		if ( is_int( $value ) || is_float( $value ) ) {
			if ( isset( $schema['minimum'] ) && $value < $schema['minimum'] ) {
				$this->errors[] = "$path: below minimum";
				$ok             = false;
			}
			if ( isset( $schema['exclusiveMinimum'] ) && $value <= $schema['exclusiveMinimum'] ) {
				$this->errors[] = "$path: below minimum";
				$ok             = false;
			}
			if ( isset( $schema['maximum'] ) && $value > $schema['maximum'] ) {
				$this->errors[] = "$path: above maximum";
				$ok             = false;
			}
		}
		if ( is_array( $value ) && array_is_list( $value ) && ( $schema['type'] ?? null ) === 'array' ) {
			$count = count( $value );
			if ( isset( $schema['minItems'] ) && $count < $schema['minItems'] ) {
				$this->errors[] = "$path: too few items";
				$ok             = false;
			}
			if ( isset( $schema['maxItems'] ) && $count > $schema['maxItems'] ) {
				$this->errors[] = "$path: too many items";
				$ok             = false;
			}
			if ( isset( $schema['items'] ) && is_array( $schema['items'] ) ) {
				foreach ( $value as $i => $item ) {
					$ok = $this->check( $item, $schema['items'], "$path/$i", $depth + 1 ) && $ok;
				}
			}
		} elseif ( is_array( $value ) && ( $schema['type'] ?? null ) === 'object' ) {
			$props = $schema['properties'] ?? array();
			foreach ( $schema['required'] ?? array() as $req ) {
				if ( ! array_key_exists( $req, $value ) ) {
					$this->errors[] = "$path: missing $req";
					$ok             = false;
				}
			}
			foreach ( $value as $key => $item ) {
				$key = (string) $key;
				if ( isset( $schema['propertyNames'] ) && ! $this->check( $key, $schema['propertyNames'], "$path/$key(key)", $depth + 1 ) ) {
					$ok = false;
					continue;
				}
				if ( isset( $props[ $key ] ) ) {
					$ok = $this->check( $item, $props[ $key ], "$path/$key", $depth + 1 ) && $ok;
				} elseif ( isset( $schema['additionalProperties'] ) ) {
					if ( false === $schema['additionalProperties'] ) {
						$this->errors[] = "$path: unexpected property $key";
						$ok             = false;
					} elseif ( is_array( $schema['additionalProperties'] ) ) {
						$ok = $this->check( $item, $schema['additionalProperties'], "$path/$key", $depth + 1 ) && $ok;
					}
				}
			}
		}
		return $ok;
	}

	/**
	 * PHP decodes {} and [] both to an empty array, and encodes that as []. Turns the empty arrays
	 * that the schema says are objects back into objects, for data that is about to be encoded.
	 *
	 * @param mixed                    $value  Valid value (assoc arrays).
	 * @param array<string,mixed>|null $schema Schema node (null = root).
	 * @param int                      $depth  Recursion guard.
	 * @return mixed
	 */
	public function restore_objects( $value, ?array $schema = null, int $depth = 0 ) {
		$schema = $schema ?? $this->root;
		if ( ! is_array( $value ) || $depth > 128 ) {
			return $value;
		}
		if ( isset( $schema['$ref'] ) ) {
			$target = $this->resolve( (string) $schema['$ref'] );
			return null === $target ? $value : $this->restore_objects( $value, $target, $depth + 1 );
		}
		foreach ( $schema['anyOf'] ?? $schema['oneOf'] ?? array() as $option ) {
			if ( $this->option_fits( $value, $option ) ) {
				return $this->restore_objects( $value, $option, $depth + 1 );
			}
		}
		$type = $schema['type'] ?? null;
		if ( 'array' === $type && is_array( $schema['items'] ?? null ) ) {
			foreach ( $value as $i => $item ) {
				$value[ $i ] = $this->restore_objects( $item, $schema['items'], $depth + 1 );
			}
		} elseif ( 'object' === $type ) {
			if ( array() === $value ) {
				return new \stdClass();
			}
			foreach ( $value as $key => $item ) {
				$node = $schema['properties'][ $key ] ?? $schema['additionalProperties'] ?? null;
				if ( is_array( $node ) ) {
					$value[ $key ] = $this->restore_objects( $item, $node, $depth + 1 );
				}
			}
		}
		return $value;
	}

	/**
	 * Whether an array value belongs to this option of a union: same container type, and the same
	 * constants (the "type" of a layer or node).
	 *
	 * @param array<mixed>        $value  Value.
	 * @param array<string,mixed> $option Schema node.
	 */
	private function option_fits( array $value, array $option ): bool {
		if ( isset( $option['$ref'] ) ) {
			$option = $this->resolve( (string) $option['$ref'] ) ?? array();
		}
		foreach ( $option['anyOf'] ?? $option['oneOf'] ?? array() as $nested ) {
			if ( $this->option_fits( $value, $nested ) ) {
				return true;
			}
		}
		if ( ! in_array( $option['type'] ?? null, array( 'object', 'array' ), true ) || ! $this->type_matches( $value, $option['type'] ) ) {
			return false;
		}
		foreach ( $option['required'] ?? array() as $key ) {
			if ( ! array_key_exists( $key, $value ) ) {
				return false;
			}
		}
		foreach ( $option['properties'] ?? array() as $key => $node ) {
			if ( isset( $node['const'], $value[ $key ] ) && $value[ $key ] !== $node['const'] ) {
				return false;
			}
		}
		return true;
	}

	/**
	 * JSON type check. PHP decodes {} and [] both to arrays; empty arrays match both.
	 *
	 * @param mixed           $value Value.
	 * @param string|string[] $type  Type(s).
	 */
	private function type_matches( $value, $type ): bool {
		foreach ( (array) $type as $t ) {
			switch ( $t ) {
				case 'object':
					if ( is_array( $value ) && ( array() === $value || ! array_is_list( $value ) ) ) {
						return true;
					}
					break;
				case 'array':
					if ( is_array( $value ) && array_is_list( $value ) ) {
						return true;
					}
					break;
				case 'string':
					if ( is_string( $value ) ) {
						return true;
					}
					break;
				case 'integer':
					if ( is_int( $value ) || ( is_float( $value ) && floor( $value ) === $value ) ) {
						return true;
					}
					break;
				case 'number':
					if ( is_int( $value ) || is_float( $value ) ) {
						return true;
					}
					break;
				case 'boolean':
					if ( is_bool( $value ) ) {
						return true;
					}
					break;
				case 'null':
					if ( null === $value ) {
						return true;
					}
					break;
			}
		}
		return false;
	}

	/**
	 * ECMAScript-style pattern match (the schema's patterns are simple and portable).
	 *
	 * @param string $pattern Pattern without delimiters.
	 * @param string $value   Subject.
	 */
	private function pattern_matches( string $pattern, string $value ): bool {
		$regex = '~' . str_replace( '~', '\~', $pattern ) . '~u';
		$res   = @preg_match( $regex, $value ); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged -- invalid patterns are reported as non-matching.
		return 1 === $res;
	}

	/**
	 * Resolves "#/$defs/name" style references.
	 *
	 * @param string $ref Reference.
	 * @return array<string,mixed>|null
	 */
	private function resolve( string $ref ): ?array {
		if ( '#' === $ref ) {
			return $this->root;
		}
		if ( 0 !== strpos( $ref, '#/' ) ) {
			return null;
		}
		$node = $this->root;
		foreach ( explode( '/', substr( $ref, 2 ) ) as $part ) {
			$part = str_replace( array( '~1', '~0' ), array( '/', '~' ), $part );
			if ( ! is_array( $node ) || ! array_key_exists( $part, $node ) ) {
				return null;
			}
			$node = $node[ $part ];
		}
		return is_array( $node ) ? $node : null;
	}
}
