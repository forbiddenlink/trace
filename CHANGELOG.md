# Changelog

## [1.3.4](https://github.com/forbiddenlink/trace/compare/v1.3.3...v1.3.4) (2027-01-02)


### Bug Fixes

* **deps:** raise the glob floor to the patched major 15 ([#181](https://github.com/forbiddenlink/trace/issues/181)) ([1da4681](https://github.com/forbiddenlink/trace/commit/1da46818acd8b7a117cb5f2f9150b2f93bfcf31a))

## [1.3.3](https://github.com/forbiddenlink/trace/compare/v1.3.2...v1.3.3) (2027-01-02)


### Bug Fixes

* **deps:** raise the glob, minimatch and tar security floors ([#179](https://github.com/forbiddenlink/trace/issues/179)) ([35cc77a](https://github.com/forbiddenlink/trace/commit/35cc77aa2ec78d1da8bb6bd75fd0aaea7c1dc18e))

## [1.3.2](https://github.com/forbiddenlink/trace/compare/v1.3.1...v1.3.2) (2026-12-30)


### Bug Fixes

* **deps:** raise tar floor to patched 8.1.9 ([#174](https://github.com/forbiddenlink/trace/issues/174)) ([949595a](https://github.com/forbiddenlink/trace/commit/949595afa58f3ee7c393465380cc1d04bf06a54a))
* **errors:** report the provider status after failed retries ([#176](https://github.com/forbiddenlink/trace/issues/176)) ([5725925](https://github.com/forbiddenlink/trace/commit/5725925dec71791864293f9b7e176db97186aa47))

## [1.3.1](https://github.com/forbiddenlink/trace/compare/v1.3.0...v1.3.1) (2026-12-25)


### Bug Fixes

* keep the accessibility score on screen ([#173](https://github.com/forbiddenlink/trace/issues/173)) ([026f8c6](https://github.com/forbiddenlink/trace/commit/026f8c6dd95c14fb66a9489a2df6e5d100978a0f))
* move on when a Gemini model takes too long ([#172](https://github.com/forbiddenlink/trace/issues/172)) ([13b2b78](https://github.com/forbiddenlink/trace/commit/13b2b78504aecc41e83aac8f16359eb76e9d262b))
* use a second Gemini model when the first is busy ([#170](https://github.com/forbiddenlink/trace/issues/170)) ([4b30182](https://github.com/forbiddenlink/trace/commit/4b30182df5b4ecf82733244d153d61ef6488329b))

## [1.3.0](https://github.com/forbiddenlink/trace/compare/v1.2.0...v1.3.0) (2026-12-25)


### Features

* run on the free Gemini tier ([#168](https://github.com/forbiddenlink/trace/issues/168)) ([badc02d](https://github.com/forbiddenlink/trace/commit/badc02df578b0594196a468bbdea7d3ff6a8676b))

## [1.2.0](https://github.com/forbiddenlink/trace/compare/v1.1.13...v1.2.0) (2026-12-24)


### Features

* add a content security policy ([13d0731](https://github.com/forbiddenlink/trace/commit/13d073101d549d16afa3e2b02021477c131f2e13))
* add eight varied example screens and keep failed generations ([950b074](https://github.com/forbiddenlink/trace/commit/950b074cba32b299fbbb5c12e6cfd10cf704f419))
* measure and show how closely the result matches the screenshot ([fe86d28](https://github.com/forbiddenlink/trace/commit/fe86d280c06a097a211bc76ea41536c57dc60fba))
* measure how closely a component matches its screenshot ([713fae4](https://github.com/forbiddenlink/trace/commit/713fae46464784ce7704e97068dcb8933578d3bb))
* open on the drop area and a real, measured result ([09e8b32](https://github.com/forbiddenlink/trace/commit/09e8b32a9eb972fbcf4a57710310a5b73903819f))
* open on the drop area and a real, measured result ([248be25](https://github.com/forbiddenlink/trace/commit/248be25480bba25659dfdb49aab2b0a33f0b9638))
* report failed generations to Sentry ([e0ff636](https://github.com/forbiddenlink/trace/commit/e0ff636c82d21c9973ce9090f62082e90771866a))
* show the measured match beside the screenshot ([a9f9b31](https://github.com/forbiddenlink/trace/commit/a9f9b31873bc209c77fc34a64f3c882450d82299))
* varied example screens, honest failures and browser tests in CI ([c1a8d17](https://github.com/forbiddenlink/trace/commit/c1a8d17ebd947d19de93b926f675f287d64c6646))


### Bug Fixes

* **api:** stop one visitor or one oversized request from draining the budget ([b32e05d](https://github.com/forbiddenlink/trace/commit/b32e05d4f10423074c81052e7bae3030ff4fff90))
* check what the preview posts back before measuring it ([710fd77](https://github.com/forbiddenlink/trace/commit/710fd77656be8c71c2c710fd49ec39e71316b9aa))
* explain why match counts differ between systems and enlarge the CodeSandbox link ([53ca9de](https://github.com/forbiddenlink/trace/commit/53ca9de92d2d335492b4884a9b7739b4053b3cf6))
* keep the number of judged elements the same on every machine ([1d4a71c](https://github.com/forbiddenlink/trace/commit/1d4a71cc76bf5bdd0eef6bf09511d6ee2374bcc4))
* place parts that look different by their pixels ([9ac4958](https://github.com/forbiddenlink/trace/commit/9ac4958b1f7ef11c590a28cb9e4cc644f3a853ac))
* report crashes the error screen catches ([b5a79b3](https://github.com/forbiddenlink/trace/commit/b5a79b3bd2525a0d99b880330d554b11e7bb66ff))
* say new traces are paused when the AI credit has run out ([86ffe1a](https://github.com/forbiddenlink/trace/commit/86ffe1a484d4c6147b2e823cf8d7aaffb9c99705))
* stop losing work and overstating results ([898a818](https://github.com/forbiddenlink/trace/commit/898a8180ef5b63b5c0bd5f9c1b5f28eb1589dca2))
* **studio:** stop losing work and scoring broken components ([2ea3551](https://github.com/forbiddenlink/trace/commit/2ea355196e957f30d8a878f108f0c6d6554f342c))
* tell visitors when new components are paused ([908212c](https://github.com/forbiddenlink/trace/commit/908212c16a36cce6203967bd876a5e18493a5154))
* tell visitors when new components are paused ([00d10ed](https://github.com/forbiddenlink/trace/commit/00d10edf975f28f74751d0aeaad87bb951ceb147))


### Performance Improvements

* show the first screen without waiting for the sandbox ([18a421c](https://github.com/forbiddenlink/trace/commit/18a421cd13843a45e1a8d6b4ea62d38ad586f7c9))
* show the first screen without waiting for the sandbox ([e1b9f7a](https://github.com/forbiddenlink/trace/commit/e1b9f7a0efa6047aece00f3d259144617036aaa9))

## [1.1.13](https://github.com/forbiddenlink/trace/compare/v1.1.12...v1.1.13) (2026-12-22)


### Bug Fixes

* **deps:** move parse5 to 8.1.1 for GHSA-wp8c-jm64-5g84 ([#157](https://github.com/forbiddenlink/trace/issues/157)) ([58b85f1](https://github.com/forbiddenlink/trace/commit/58b85f18441453c2289549dd7fa8c4516f15a05c))

## [1.1.12](https://github.com/forbiddenlink/trace/compare/v1.1.11...v1.1.12) (2026-12-16)


### Bug Fixes

* **deps:** patch vite and semver advisories ([#155](https://github.com/forbiddenlink/trace/issues/155)) ([8928054](https://github.com/forbiddenlink/trace/commit/89280549e3aa4dbcbbc1b1dcbb0c60a04cf4f1bd))

## [1.1.11](https://github.com/forbiddenlink/trace/compare/v1.1.10...v1.1.11) (2026-12-08)


### Bug Fixes

* **deps:** raise minimatch override floor to 11.0.10 ([#153](https://github.com/forbiddenlink/trace/issues/153)) ([3a40a15](https://github.com/forbiddenlink/trace/commit/3a40a15357f2e1750a1dbfbb6a3512952bdca30a))

## [1.1.10](https://github.com/forbiddenlink/trace/compare/v1.1.9...v1.1.10) (2026-12-07)


### Bug Fixes

* **release:** request workflows permission on the release app token ([#151](https://github.com/forbiddenlink/trace/issues/151)) ([dc38285](https://github.com/forbiddenlink/trace/commit/dc382856c63a25eaf1c1500be8b41a71cc98bc34))

## [1.1.9](https://github.com/forbiddenlink/trace/compare/v1.1.8...v1.1.9) (2026-12-06)


### Bug Fixes

* **deps:** raise cross-spawn floor to 7.1.1 for GHSA-w3gc-668g-rf8f ([#149](https://github.com/forbiddenlink/trace/issues/149)) ([55c4295](https://github.com/forbiddenlink/trace/commit/55c4295b15b6784cd026a222350314e1848f22f0))

## [1.1.8](https://github.com/forbiddenlink/trace/compare/v1.1.7...v1.1.8) (2026-12-06)


### Bug Fixes

* **deps:** raise cross-spawn and tar floors for GHSA-ghv9-86vm-4v8m and tar 8 advisories ([#147](https://github.com/forbiddenlink/trace/issues/147)) ([160ed97](https://github.com/forbiddenlink/trace/commit/160ed972adc9d491f796b5fcc18e09eb1d26baa2))

## [1.1.7](https://github.com/forbiddenlink/trace/compare/v1.1.6...v1.1.7) (2026-12-01)


### Bug Fixes

* **deps:** upgrade Upstash SDKs for 2026-11 security advisories ([#144](https://github.com/forbiddenlink/trace/issues/144)) ([4e50121](https://github.com/forbiddenlink/trace/commit/4e5012109501e6215d01c2894ee96ee7d9e895bf))

## [1.1.6](https://github.com/forbiddenlink/trace/compare/v1.1.5...v1.1.6) (2026-12-01)


### Bug Fixes

* **deps:** add glob@13 override for GHSA-qxr8-q827-836c ([#142](https://github.com/forbiddenlink/trace/issues/142)) ([c17c834](https://github.com/forbiddenlink/trace/commit/c17c8342e7f58f633fb87d37c5f78e879c69ede7))

## [1.1.5](https://github.com/forbiddenlink/trace/compare/v1.1.4...v1.1.5) (2026-11-25)


### Bug Fixes

* **gemini:** default to gemini-3.6-flash before gemini-2.5-flash shuts down ([#137](https://github.com/forbiddenlink/trace/issues/137)) ([adc182d](https://github.com/forbiddenlink/trace/commit/adc182d0471e149425be63859bee496e8afcff4b))

## [1.1.4](https://github.com/forbiddenlink/trace/compare/v1.1.3...v1.1.4) (2026-11-22)


### Bug Fixes

* **deps:** resolve the minimatch advisory ([#134](https://github.com/forbiddenlink/trace/issues/134)) ([d49b86d](https://github.com/forbiddenlink/trace/commit/d49b86d62c633a1e8e23ed44f70e0f8cc94ddff5))

## [1.1.3](https://github.com/forbiddenlink/trace/compare/v1.1.2...v1.1.3) (2026-11-15)


### Bug Fixes

* **preview:** pin lucide-react in Sandpack instead of 'latest' ([#130](https://github.com/forbiddenlink/trace/issues/130)) ([85b41d6](https://github.com/forbiddenlink/trace/commit/85b41d67d19f7e1e241eb6cbd8b57f6d3bc3f126))

## [1.1.2](https://github.com/forbiddenlink/trace/compare/v1.1.1...v1.1.2) (2026-11-15)


### Bug Fixes

* **seo:** meta description no longer claims it uses the visitor's design system ([#128](https://github.com/forbiddenlink/trace/issues/128)) ([bc3c238](https://github.com/forbiddenlink/trace/commit/bc3c238a6c59d9d5b9bd7035f8b344273aa2d98c))

## [1.1.1](https://github.com/forbiddenlink/trace/compare/v1.1.0...v1.1.1) (2026-11-13)


### Bug Fixes

* **api:** durable per-IP and global rate limit on paid /api/generate ([#126](https://github.com/forbiddenlink/trace/issues/126)) ([92ad92c](https://github.com/forbiddenlink/trace/commit/92ad92cce3628369a26c742f376744f0f491aa47))

## [1.1.0](https://github.com/forbiddenlink/trace/compare/v1.0.9...v1.1.0) (2026-11-03)


### Features

* tracing-paper identity with a before/after trace plate ([#123](https://github.com/forbiddenlink/trace/issues/123)) ([b97f35f](https://github.com/forbiddenlink/trace/commit/b97f35ff61f5237b22cef9b946cb8cc4047ca712))

## [1.0.9](https://github.com/forbiddenlink/trace/compare/v1.0.8...v1.0.9) (2026-10-27)


### Bug Fixes

* **deps:** bump vitest to 4.1.12 and raise undici floor to 7.30.1 ([#118](https://github.com/forbiddenlink/trace/issues/118)) ([ab2a1fb](https://github.com/forbiddenlink/trace/commit/ab2a1fb79bc364a250a05d991efdf4aaab5e333a))

## [1.0.8](https://github.com/forbiddenlink/trace/compare/v1.0.7...v1.0.8) (2026-10-20)


### Bug Fixes

* **deps:** cap unbounded pnpm overrides at the next major ([#111](https://github.com/forbiddenlink/trace/issues/111)) ([0d0fd28](https://github.com/forbiddenlink/trace/commit/0d0fd28eb90583f2fc7bae04768adbe8ce83ee9d))

## [1.0.7](https://github.com/forbiddenlink/trace/compare/v1.0.6...v1.0.7) (2026-10-19)


### Bug Fixes

* **deps:** clear transitive CVEs with bounded overrides ([#107](https://github.com/forbiddenlink/trace/issues/107)) ([8b83cd5](https://github.com/forbiddenlink/trace/commit/8b83cd5b800e0ad0bbf08ba6f5fe370bb57eb3e2))

## [1.0.6](https://github.com/forbiddenlink/trace/compare/v1.0.5...v1.0.6) (2026-10-13)


### Bug Fixes

* **deps:** apply override fix plan ([#98](https://github.com/forbiddenlink/trace/issues/98)) ([c5f4132](https://github.com/forbiddenlink/trace/commit/c5f41323d90eb121da4971edee2e94314fc9ac59))
* **deps:** apply override fix plan (round 2) ([#99](https://github.com/forbiddenlink/trace/issues/99)) ([80efed2](https://github.com/forbiddenlink/trace/commit/80efed2e6e6d19ebbd98d44736b106509216c3b5))
* **deps:** raise shell-quote floor to 1.11.0 to clear critical CVE ([#105](https://github.com/forbiddenlink/trace/issues/105)) ([c5f3f6f](https://github.com/forbiddenlink/trace/commit/c5f3f6f24ba59393ba2ecb5f5084d37dbf4fe6d8))
* guard view transition against hidden tabs (TRACE-1) ([#100](https://github.com/forbiddenlink/trace/issues/100)) ([d7b790f](https://github.com/forbiddenlink/trace/commit/d7b790f902de708f5a05c24f857b652da7db8f01))

## [1.0.5](https://github.com/forbiddenlink/trace/compare/v1.0.4...v1.0.5) (2026-09-09)


### Bug Fixes

* **deps:** replace framer-motion with motion, keep the audit report ([#85](https://github.com/forbiddenlink/trace/issues/85)) ([9520818](https://github.com/forbiddenlink/trace/commit/952081867e516c1e5ab2573bd58674eddd1fac8e))
* **seo:** add robots.txt, sitemap.xml, llms.txt, and canonical tag ([#76](https://github.com/forbiddenlink/trace/issues/76)) ([5c998cf](https://github.com/forbiddenlink/trace/commit/5c998cf9ab743a9331fcf020e2555a3686917038))

## [1.0.4](https://github.com/forbiddenlink/trace/compare/v1.0.3...v1.0.4) (2026-09-03)


### Bug Fixes

* **deps:** replace dependency framer-motion with motion ^12.43.0 ([#61](https://github.com/forbiddenlink/trace/issues/61)) ([f29e0e1](https://github.com/forbiddenlink/trace/commit/f29e0e12b8f59aa9f8654771820631a3e52e8817))
* renovate config drift ([9be5bdc](https://github.com/forbiddenlink/trace/commit/9be5bdc1c7c9366c4ab5440d09891644af52b6ed))

## [1.0.3](https://github.com/forbiddenlink/trace/compare/v1.0.2...v1.0.3) (2026-09-02)


### Bug Fixes

* **ci:** let pnpm/action-setup read the version from packageManager ([928e17a](https://github.com/forbiddenlink/trace/commit/928e17ac66f7774d26caba0450af52c37e750d04))

## [1.0.2](https://github.com/forbiddenlink/trace/compare/v1.0.1...v1.0.2) (2026-08-29)


### Bug Fixes

* **deps:** move resolution overrides to package.json and add missing patches ([#53](https://github.com/forbiddenlink/trace/issues/53)) ([efaa4f4](https://github.com/forbiddenlink/trace/commit/efaa4f4da1e66bbf810cc2a8d888eddd1bf42702))

## [1.0.1](https://github.com/forbiddenlink/trace/compare/v1.0.0...v1.0.1) (2026-08-29)


### Bug Fixes

* **ci:** remove pnpm/action-setup version pin to avoid packageManager conflict ([#51](https://github.com/forbiddenlink/trace/issues/51)) ([acf4b67](https://github.com/forbiddenlink/trace/commit/acf4b6729d1a9e9716da8b07068b392539366ca5))

## 1.0.0 (2026-08-09)


### Features

* accessibility score + one-click fix on generated components ([b4b9bf8](https://github.com/forbiddenlink/trace/commit/b4b9bf8f782780e7f149b1fb9b333798887be5e8))
* component improvements ([d59d79d](https://github.com/forbiddenlink/trace/commit/d59d79d66ed6d4b2a188df4bc834136206617c42))
* editorial hero empty state with an ambient trace demonstration ([8507ccf](https://github.com/forbiddenlink/trace/commit/8507ccffcfe64ea186398299a386a714d1d98479))
* example gallery (zero-cred demo) + compare slider, export, dark mode ([ca6959b](https://github.com/forbiddenlink/trace/commit/ca6959b6a4fcb3685a30af6312b3fbd9367c03c2))
* extract hooks, add accessibility features and E2E tests ([e96ae08](https://github.com/forbiddenlink/trace/commit/e96ae08d01578d0a41a9d46ab1f05dd702fa3de8))
* plotter generation sequence, craft polish, reliable a11y; drop grid background ([759fc93](https://github.com/forbiddenlink/trace/commit/759fc936c6055da0e7f4106d2d29672832a01b7c))
* precision-polish visual system ([806abfe](https://github.com/forbiddenlink/trace/commit/806abfe5bbf3f044471e0bbcfc43c059f97817c4))
* redesign to a precision-drafting visual system ([3664d2f](https://github.com/forbiddenlink/trace/commit/3664d2f74105736803301b2bf9136a2b28545237))
* refine-with-prompt, confidence-graded refine targets, draw-to-instruct ([8e96a94](https://github.com/forbiddenlink/trace/commit/8e96a94c2508efba98f4b164ccc77b84dae01d29))
* revive abandoned project as Trace — screenshot to live component studio ([acf6f9c](https://github.com/forbiddenlink/trace/commit/acf6f9c0a7c6f28b021f5ea8c46b895c730cefc0))
* self-repair loop + make Algolia optional, drop dead deps ([93053ce](https://github.com/forbiddenlink/trace/commit/93053ce75853106e30302d7609a008eb9d7784c0))
* **sentry:** add error tracking to Vite SPA ([3c60cd6](https://github.com/forbiddenlink/trace/commit/3c60cd621d4d8e3a843c3de03ee400f8a0c6c651))
* trace-line signature, bounding boxes, honest grounding ([8203476](https://github.com/forbiddenlink/trace/commit/820347642c37a1b66e6e8b371e1231031962b5f0))
* **ui:** surface instant examples in the first viewport + grounding trust readout ([22ee1ca](https://github.com/forbiddenlink/trace/commit/22ee1cadd1f2e8ae5d14f2ca27fc05daaa63b14f))


### Bug Fixes

* add required maxDuration to TriggerConfig ([7ff84e3](https://github.com/forbiddenlink/trace/commit/7ff84e33836f15228195251294520110a5e1b462))
* align package.json name with project identity ([f9338f3](https://github.com/forbiddenlink/trace/commit/f9338f3053882fccc39378685f178a6c065b6d4a))
* **api:** best-effort per-IP rate limit on the public generate endpoint ([1fee335](https://github.com/forbiddenlink/trace/commit/1fee3353412c22a6284a8fc1f2991ac00c09e5e8))
* **api:** cap Gemini 2.5 thinking budget so structured output isn't truncated ([2b8e005](https://github.com/forbiddenlink/trace/commit/2b8e005c139ffe902f30150db21ccbe1a450c696))
* **build:** migrate PostCSS config to @tailwindcss/postcss for v4 compatibility ([fb8f520](https://github.com/forbiddenlink/trace/commit/fb8f52096074135fcb2e7110cfef3b5c6c6a8141))
* bundle catalog as a module + lazy-load esbuild for serverless ([e16cf54](https://github.com/forbiddenlink/trace/commit/e16cf549ed40bf5360f12d949ed8c8e311adac16))
* cap cookie override below v2 to prevent @supabase/ssr build break ([f72b4d3](https://github.com/forbiddenlink/trace/commit/f72b4d360985e1ab89d0b9d2eb32e4a68985bc28))
* **deps:** add pnpm-workspace overrides for security patches ([2edb756](https://github.com/forbiddenlink/trace/commit/2edb7563afac61b73a1beaa99f3228910a8305eb))
* **deps:** pin pnpm and keep security overrides in package.json ([f728d1f](https://github.com/forbiddenlink/trace/commit/f728d1fe5e4767f5b4d44b0f73bf268ed56fc4ea))
* load Tailwind in the Sandpack preview so generated components are styled ([f483822](https://github.com/forbiddenlink/trace/commit/f483822c769d5e197c6dc8cf5953a58d381f7f4b))
* make the serverless function fully self-contained ([37a25c9](https://github.com/forbiddenlink/trace/commit/37a25c99e63887dae8469ec7d44bbdc141140539))
* move OpenAI key server-side and harden CI pipeline ([e6c4911](https://github.com/forbiddenlink/trace/commit/e6c49114c6042d81abd14c2ec178829417b59df7))
* narrow undici override to &lt;8 to satisfy jsdom@29 dependency ([#38](https://github.com/forbiddenlink/trace/issues/38)) ([c187100](https://github.com/forbiddenlink/trace/commit/c18710081bf402112cc1f599f6499d9090138a5c))
* never echo provider error details to the client ([bc4a9cc](https://github.com/forbiddenlink/trace/commit/bc4a9cc20fdb9acd67c73338ad5f9bc1d6095d46))
* patch all dependency vulnerabilities ([706ecf6](https://github.com/forbiddenlink/trace/commit/706ecf60cc54efee54d89e29b61035c190e7405a))
* patch minimatch + brace-expansion ReDoS via scoped overrides ([4923a45](https://github.com/forbiddenlink/trace/commit/4923a456f136cd6e2d35b7f773dce81860ed0fcf))
* re-trace preserves work on failure; persist dark-editor theme ([721b215](https://github.com/forbiddenlink/trace/commit/721b21537c643bd15fceda6142199a25e1f35af8))
* repair-on-examples crash, non-destructive errors, cost guards ([9d2e4ff](https://github.com/forbiddenlink/trace/commit/9d2e4ff6a28b7d435e3e4dd35134fdf685d55637))
* resolve CI failures — lint errors and broken overrides ([7afce5a](https://github.com/forbiddenlink/trace/commit/7afce5a601104b51eeadef86616430d5a939201a))
* resolve merge conflicts and patch security vulnerabilities ([0e6ee89](https://github.com/forbiddenlink/trace/commit/0e6ee8921304d5dbd0b3fe28e2e589cc9b518645))
* **security:** override shell-quote &gt;=1.8.4 (GHSA critical) ([#30](https://github.com/forbiddenlink/trace/issues/30)) ([19e8ce1](https://github.com/forbiddenlink/trace/commit/19e8ce1582831b714ff0028a99350dd9ec8e7edd))
* tablet ambient demo, full-width code tab, sample feedback, trace-line clarity ([8108755](https://github.com/forbiddenlink/trace/commit/81087556f7fade18963d93dc8323715379f9fa09))
* **ui:** only draw trace lines in the three-column layout ([36fdbdb](https://github.com/forbiddenlink/trace/commit/36fdbdbf212d7b96057a66d6b9e07d8010a6738b))
* **ui:** re-run the accessibility check after every generation ([d8599f7](https://github.com/forbiddenlink/trace/commit/d8599f78b08cf589c6a2f1eba1042a0a087ee887))
* use pnpm in CI instead of npm ([1b69fcc](https://github.com/forbiddenlink/trace/commit/1b69fcc5df220bdb59d93c235c593dae998c3c84))
