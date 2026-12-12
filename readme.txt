=== VASTCR: AI Creative Studio ===
Contributors: vastcr
Tags: slider, landing page, lookbook, animation, ai
Requires at least: 6.5
Tested up to: 7.1
Requires PHP: 8.1
Stable tag: 0.1.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Design animated lookbooks, landing pages, sliders, social creatives and product ads in a premium visual studio, and let AI agents create them for you.

== Description ==

VASTCR is a visual creative studio for WordPress. Build editorial lookbooks, scroll-storytelling landing pages, sliders, social media creatives and product advertisements on a real design canvas with layers, a timeline, keyframes, responsive artboards and audio.

* **Studio**: a full-screen editor with layers, properties, scenes, responsive artboards (desktop, tablet, mobile, square, portrait, story), undo/redo and revisions.
* **Motion**: entrance, exit and loop animations, keyframes and easing on a timeline. Visitors who prefer reduced motion see a still version.
* **WooCommerce**: product cards and shoppable hotspots that always show live prices and links.
* **Fast on the frontend**: projects are rendered as semantic HTML on the server. A small player script adds the motion and loads only the features a project uses.
* **Works offline from the cloud**: your projects and media stay in your WordPress site and keep working without any external service.
* **AI agents (optional)**: connect the site to VASTCR Cloud and let Claude, ChatGPT or another MCP client create and refine projects for you. Everything an assistant creates is saved as a draft.

Embed a project with the "VASTCR Project" block or the `[vastcr id="123"]` shortcode. To show it on a website outside WordPress, turn on "Allow on other websites" in Export & embed and paste the code there.

== External services ==

This plugin works fully without any external service. Connecting to VASTCR Cloud is optional and only happens when an administrator clicks "Connect to VASTCR Cloud" in the plugin.

**VASTCR Cloud** (https://vastcr.com) lets AI assistants authorised by the site administrator work with VASTCR projects on this site.

* When connecting, the site URL, its REST API URL, the WordPress and plugin versions, whether WooCommerce is active and the connecting user's login name are sent to VASTCR Cloud to create the connection. A shared signing secret is exchanged so both sides can verify each other's requests.
* While connected, VASTCR Cloud sends signed requests to this site's VASTCR REST endpoints on behalf of the AI assistants the administrator authorised. Responses can contain VASTCR project documents, product information (names, prices, images, links) and brand settings. VASTCR Cloud processes this data in transit and does not store project content.
* When disconnecting or uninstalling, the plugin notifies VASTCR Cloud so the connection is revoked.
* Official templates (optional): when you or a connected AI assistant uses an official template, the site downloads the template package (JSON) and its images from the VASTCR template CDN referenced by VASTCR Cloud, verifies the package checksum, and stores the result in your Media Library. No executable code is downloaded. Studio's Templates screen lists the official catalog from VASTCR Cloud only after the site is connected.
* Music library (optional): after the site is connected, Studio's video export lists background music tracks from VASTCR Cloud. A track is downloaded to your browser only when you preview it or use it in a video; nothing about your site or project is sent.

Terms of Service: https://vastcr.com/en/terms. Privacy Policy: https://vastcr.com/en/privacy

== Installation ==

1. Install and activate the plugin.
2. Open **VASTCR** in the admin menu and create your first project.
3. Optional: in VASTCR → Settings, click "Connect to VASTCR Cloud" to use AI assistants.

== Frequently Asked Questions ==

= Do my projects depend on VASTCR Cloud? =

No. Projects, media and the player are stored and served by your WordPress site.

= Which users can use the Studio? =

Users who can edit posts can create and edit their own projects; publishing requires the ability to publish posts. Connecting to VASTCR Cloud requires an administrator.

= Can I show a project on a website that does not use WordPress? =

Yes. Publish the project, open Export & embed, choose "Other website", allow it and paste the code into the other website. The project uses its desktop, tablet or mobile design depending on the space it gets, and it changes there whenever you publish. It is off for every project until you allow it.

The project is loaded from your WordPress site, so your site has to be online. Product prices stay live, and links open in the full window. An A/B test on a page does not run inside an embed: visitors there always see the original.

= Can I choose which websites show my project? =

Yes. List them under "Allowed websites". Browsers then refuse to show the project inside any other website. The embed address itself can still be opened directly, so do not use this to keep a project private.

== Credits ==

* Video export uses [Mediabunny](https://mediabunny.dev) (MPL-2.0) with its AAC encoder (MPL-2.0, loaded only in browsers without a native AAC encoder), [modern-screenshot](https://github.com/qq15725/modern-screenshot) (MIT) and the browser's WebCodecs API; rendering happens entirely in your browser.
* Studio interface: [Lucide](https://lucide.dev) icons (ISC), [Zustand](https://github.com/pmndrs/zustand) (MIT) and [Zod](https://zod.dev) (MIT).
* Bundled fonts: Inter, Manrope, Space Grotesk, Fraunces, Playfair Display, Cormorant Garamond, DM Serif Display. SIL Open Font License 1.1 (license files in assets/fonts).

== Changelog ==

= 0.1.0 =
* First development release.
