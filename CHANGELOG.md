# Changelog

## [0.17.0](https://github.com/DumiFlex/watchwright/compare/v0.16.2...v0.17.0) (2026-12-23)


### Features

* several dashboards per pack, each with an audience (server) ([#266](https://github.com/DumiFlex/watchwright/issues/266)) ([ac12f3c](https://github.com/DumiFlex/watchwright/commit/ac12f3c3a6bac42fa739fea79043ac5b2c6ff160))
* switch between a pack's dashboards, make new ones, pick the public one ([#267](https://github.com/DumiFlex/watchwright/issues/267)) ([ac9fcab](https://github.com/DumiFlex/watchwright/commit/ac9fcab6494d1f6e3453f95eb16a0c92db6eab61))


### Bug Fixes

* check MCP call_action input against the action's schema, and refuse fields an action doesn't take ([#269](https://github.com/DumiFlex/watchwright/issues/269)) ([614755b](https://github.com/DumiFlex/watchwright/commit/614755b4903733aa449a25b04c73f217b556a885))
* harden the server for self-hosting ([#271](https://github.com/DumiFlex/watchwright/issues/271)) ([800f25e](https://github.com/DumiFlex/watchwright/commit/800f25ef93dfecfb61e9c419714c3387c0b74255))
* layout defects found in a sweep of the web app ([#270](https://github.com/DumiFlex/watchwright/issues/270)) ([3698e4f](https://github.com/DumiFlex/watchwright/commit/3698e4fc5d278347ea2570951db7d00494cc40da))

## [0.16.2](https://github.com/DumiFlex/watchwright/compare/v0.16.1...v0.16.2) (2026-11-12)


### Bug Fixes

* hide browser console windows on Windows with Playwright 1.65 ([#261](https://github.com/DumiFlex/watchwright/issues/261)) ([50865c8](https://github.com/DumiFlex/watchwright/commit/50865c8cb6ce1b198a2bf8dae6d1959d9731306d))

## [0.16.1](https://github.com/DumiFlex/watchwright/compare/v0.16.0...v0.16.1) (2026-11-11)


### Bug Fixes

* **web:** keep a run's tab title and icon in step with live progress ([#257](https://github.com/DumiFlex/watchwright/issues/257)) ([4ab281b](https://github.com/DumiFlex/watchwright/commit/4ab281b4b413fd72e017a7829c11ff984cf23689))

## [0.16.0](https://github.com/DumiFlex/watchwright/compare/v0.15.1...v0.16.0) (2026-11-10)


### Features

* build packs again when their files change outside Watchwright, with a refresh icon ([#250](https://github.com/DumiFlex/watchwright/issues/250)) ([c1bdb39](https://github.com/DumiFlex/watchwright/commit/c1bdb39406680c35bce523353f6ac99c48e10c8e))
* frame rate setting for attempt videos ([#249](https://github.com/DumiFlex/watchwright/issues/249)) ([e487ac9](https://github.com/DumiFlex/watchwright/commit/e487ac938b748108580083220f0ec5e02814ae79))
* Get ffmpeg downloads a full ffmpeg so videos can be finished on the graphics card ([#247](https://github.com/DumiFlex/watchwright/issues/247)) ([ead68c0](https://github.com/DumiFlex/watchwright/commit/ead68c0e587cb5a0d6448c237a9dcd96e058d167))
* live view as a video stream for viewers on another computer ([#252](https://github.com/DumiFlex/watchwright/issues/252)) ([e94122a](https://github.com/DumiFlex/watchwright/commit/e94122a6dd0f0043df59740864bde26ac2ee244f))
* live view plays frames at their capture times (playback buffer) ([#251](https://github.com/DumiFlex/watchwright/issues/251)) ([04d8f21](https://github.com/DumiFlex/watchwright/commit/04d8f214043f120c9270af6070ea140880f70e28))
* record attempt videos frame by frame and encode them after the attempt, on the graphics card when it can ([#246](https://github.com/DumiFlex/watchwright/issues/246)) ([fb2fd54](https://github.com/DumiFlex/watchwright/commit/fb2fd541ce27be6c917b4df6356cd9aa9473d51b))


### Bug Fixes

* no more noise in the dark areas of videos: sharper frames and the full brightness range ([#248](https://github.com/DumiFlex/watchwright/issues/248)) ([5720330](https://github.com/DumiFlex/watchwright/commit/572033059e07554373b62304e40a985170be4257))
* watchwright wait no longer fails when the seconds left have a fraction of a millisecond ([#254](https://github.com/DumiFlex/watchwright/issues/254)) ([4aced12](https://github.com/DumiFlex/watchwright/commit/4aced12cfe10e7ea93942cbe5e561929d96f11cb))

## [0.15.1](https://github.com/DumiFlex/watchwright/compare/v0.15.0...v0.15.1) (2026-11-04)


### Bug Fixes

* compress kept videos retries the rename while Windows holds the file ([#243](https://github.com/DumiFlex/watchwright/issues/243)) ([115efbd](https://github.com/DumiFlex/watchwright/commit/115efbd8637f0e464cf5a8d9f06390b3fa4819fb))
* compress report takes the job before reading videos ([#241](https://github.com/DumiFlex/watchwright/issues/241)) ([175ec03](https://github.com/DumiFlex/watchwright/commit/175ec0306757a641c9726a6eb947b35500fa95e5))

## [0.15.0](https://github.com/DumiFlex/watchwright/compare/v0.14.2...v0.15.0) (2026-11-04)


### Features

* high video quality and an attempt video that follows tabs ([#237](https://github.com/DumiFlex/watchwright/issues/237)) ([5367064](https://github.com/DumiFlex/watchwright/commit/53670643927e55721c9f715c3d3bf6caf03c360c))

## [0.14.2](https://github.com/DumiFlex/watchwright/compare/v0.14.1...v0.14.2) (2026-11-03)


### Bug Fixes

* **web:** set Admin and Settings group headings apart from their links ([#233](https://github.com/DumiFlex/watchwright/issues/233)) ([c1763fa](https://github.com/DumiFlex/watchwright/commit/c1763fae74539de1fa73d443fabdd4d055e55df6))

## [0.14.1](https://github.com/DumiFlex/watchwright/compare/v0.14.0...v0.14.1) (2026-11-03)


### Bug Fixes

* **packs:** delete nested packs, upload leftovers and folders no pack uses ([#229](https://github.com/DumiFlex/watchwright/issues/229)) ([b91ae6e](https://github.com/DumiFlex/watchwright/commit/b91ae6e6b1e49c741e588e710f6090111283f552))

## [0.14.0](https://github.com/DumiFlex/watchwright/compare/v0.13.0...v0.14.0) (2026-11-03)


### Features

* **auth:** link single sign-on to existing accounts ([#224](https://github.com/DumiFlex/watchwright/issues/224)) ([e5fdb14](https://github.com/DumiFlex/watchwright/commit/e5fdb1451b1c32551ab5af17758d916dc422da74))


### Bug Fixes

* **packs:** re-add, update and delete the files of removed packs ([#225](https://github.com/DumiFlex/watchwright/issues/225)) ([cb8e6e9](https://github.com/DumiFlex/watchwright/commit/cb8e6e9842e48a8379fa5297cddea9286185c1ed))

## [0.13.0](https://github.com/DumiFlex/watchwright/compare/v0.12.0...v0.13.0) (2026-11-03)


### Features

* let admins keep a pack to chosen people and groups ([#213](https://github.com/DumiFlex/watchwright/issues/213)) ([582526f](https://github.com/DumiFlex/watchwright/commit/582526f479ef03fbc01cb0829782a809db857d43))
* let users propose code changes for admins to review ([#208](https://github.com/DumiFlex/watchwright/issues/208)) ([9e30120](https://github.com/DumiFlex/watchwright/commit/9e30120d1d313926915ffacd87e9672c8593c0ad))
* pack tasks, teardown and pack state for putting a site back around runs ([#216](https://github.com/DumiFlex/watchwright/issues/216)) ([fc92bbf](https://github.com/DumiFlex/watchwright/commit/fc92bbfee14b8d5bf2482da14a2998766b9d1635))
* pick who sees a pack from its page, and groups for pack access ([#214](https://github.com/DumiFlex/watchwright/issues/214)) ([00478cc](https://github.com/DumiFlex/watchwright/commit/00478cc8f84edcf418517c25be6a89fd7f817948))
* run runners as background services and remove them from their machine ([#212](https://github.com/DumiFlex/watchwright/issues/212)) ([a54374a](https://github.com/DumiFlex/watchwright/commit/a54374a73c8541dd8f1bd2d81e2aea8cb6880993))
* split Settings into Account, Settings and Admin pages ([#203](https://github.com/DumiFlex/watchwright/issues/203)) ([3b1ea7e](https://github.com/DumiFlex/watchwright/commit/3b1ea7e2fdaf2de45452102a607ce2db956bfc9e))
* video quality setting and Compress kept videos ([#207](https://github.com/DumiFlex/watchwright/issues/207)) ([7ff97d9](https://github.com/DumiFlex/watchwright/commit/7ff97d9cad2055f9af092bf18b902b1441ef89ea))
* **web:** on this page outline, top and bottom jumps, pack page tabs ([#204](https://github.com/DumiFlex/watchwright/issues/204)) ([8395305](https://github.com/DumiFlex/watchwright/commit/8395305ac7f1f46820cd875d6644e66425dc7e4a))


### Bug Fixes

* bring a pack's shared files along when it moves, and say when they're missing ([#215](https://github.com/DumiFlex/watchwright/issues/215)) ([5132319](https://github.com/DumiFlex/watchwright/commit/5132319643487ddaabbc1db05c072f6dd9c7bf16))
* files of a hidden pack's runs could be read through other spellings of their path ([#217](https://github.com/DumiFlex/watchwright/issues/217)) ([477815f](https://github.com/DumiFlex/watchwright/commit/477815ff848d2b318e5876c6de978bedc9aeac73))
* keep pack task runs off the dashboard and out of what a new run copies ([#219](https://github.com/DumiFlex/watchwright/issues/219)) ([1273bef](https://github.com/DumiFlex/watchwright/commit/1273bef741dfd1c5ff30efd39b52b21a856f0afc))
* keep schedule, recording and approval events of a hidden pack from people who can't see it ([#218](https://github.com/DumiFlex/watchwright/issues/218)) ([87ef222](https://github.com/DumiFlex/watchwright/commit/87ef22227161e812da5254072296514d2926f47e))
* make pack code admin-only and keep YAML tests to web addresses and the pack folder ([#205](https://github.com/DumiFlex/watchwright/issues/205)) ([68d915a](https://github.com/DumiFlex/watchwright/commit/68d915a2549bd39701c41fd63f4d44fcec97d2a3))
* only admins change public dashboard tiles ([#211](https://github.com/DumiFlex/watchwright/issues/211)) ([ee11280](https://github.com/DumiFlex/watchwright/commit/ee112809b3fda11b99d8682acbbe27214431f397))
* problems found on Windows: the sign-in entry of a second server, status --port, empty videos after a kill ([#220](https://github.com/DumiFlex/watchwright/issues/220)) ([a973176](https://github.com/DumiFlex/watchwright/commit/a9731769b8e83ed5453ff18916fb971f02eb2973))
* show folders in Explorer again on Windows ([#206](https://github.com/DumiFlex/watchwright/issues/206)) ([4f374e7](https://github.com/DumiFlex/watchwright/commit/4f374e7f827c36d943c11ba2ef1e13192aeb6a5e))
* **web:** stop the page flickering when signing out ([#210](https://github.com/DumiFlex/watchwright/issues/210)) ([6288636](https://github.com/DumiFlex/watchwright/commit/628863670cf4b5ac34c7a1d486260a2b7cc0b565))

## [0.12.0](https://github.com/DumiFlex/watchwright/compare/v0.11.1...v0.12.0) (2026-11-02)


### Features

* update Watchwright from its page or with watchwright update ([#198](https://github.com/DumiFlex/watchwright/issues/198)) ([6c212ad](https://github.com/DumiFlex/watchwright/commit/6c212ad54f4f2709b95007f81b70ec17c9195936))

## [0.11.1](https://github.com/DumiFlex/watchwright/compare/v0.11.0...v0.11.1) (2026-11-02)


### Bug Fixes

* the Docker image takes over root-owned data and pack folders ([#194](https://github.com/DumiFlex/watchwright/issues/194)) ([ad185a5](https://github.com/DumiFlex/watchwright/commit/ad185a51d51e541bd2841815428fd2ec981f9d1d))

## [0.11.0](https://github.com/DumiFlex/watchwright/compare/v0.10.0...v0.11.0) (2026-11-02)


### Features

* a pack's dashboard on its page, with every kind of tile ([#182](https://github.com/DumiFlex/watchwright/issues/182)) ([26d40bf](https://github.com/DumiFlex/watchwright/commit/26d40bf53e9ad84284f57df215e663eb7fac2109))
* change a run's settings while it goes ([#161](https://github.com/DumiFlex/watchwright/issues/161)) ([96e58d5](https://github.com/DumiFlex/watchwright/commit/96e58d534c67ef7d940085b75b0ffc93c3586ce8))
* clean up old runs by age or count, by hand or once a day ([#164](https://github.com/DumiFlex/watchwright/issues/164)) ([db25fa0](https://github.com/DumiFlex/watchwright/commit/db25fa0c959ea2ab7e219d678d211fd58993aea8))
* customize a pack's dashboard on its page, and every tile on #/kit ([#183](https://github.com/DumiFlex/watchwright/issues/183)) ([1e14217](https://github.com/DumiFlex/watchwright/commit/1e142174572bccd3b7d1ed08d19e62e37bac41d8))
* dashboard tiles on the public status page, and shared runs with their tiles, texts and reviews ([#184](https://github.com/DumiFlex/watchwright/issues/184)) ([8082916](https://github.com/DumiFlex/watchwright/commit/8082916d222bd9494ed621bf20b16269f35a0598))
* Docker image, server mode and self-hosting guide ([#176](https://github.com/DumiFlex/watchwright/issues/176)) ([ee04616](https://github.com/DumiFlex/watchwright/commit/ee046169997719ec473351fddc27fcb270150b95))
* keep videos only on problems, and record a video of the whole run ([#162](https://github.com/DumiFlex/watchwright/issues/162)) ([c913938](https://github.com/DumiFlex/watchwright/commit/c9139384a29af670e4bd3d02b00b4e8c79d32dab))
* optional login with users, roles and API tokens ([#169](https://github.com/DumiFlex/watchwright/issues/169)) ([dae692e](https://github.com/DumiFlex/watchwright/commit/dae692ebd09f37a841428073e2b518707e8577e5))
* pack dashboards on the server: the dashboard block, tile data and changes kept per pack ([#181](https://github.com/DumiFlex/watchwright/issues/181)) ([803f088](https://github.com/DumiFlex/watchwright/commit/803f088785f7574e61921aa66b4ce313cc0f3365))
* resume interrupted runs when Watchwright starts, and alert when a run is interrupted ([#166](https://github.com/DumiFlex/watchwright/issues/166)) ([546f172](https://github.com/DumiFlex/watchwright/commit/546f172931c0754d71f54b93dabdfc79bb5bdbf6))
* runners, so a server's runs reach sites on another machine ([#179](https://github.com/DumiFlex/watchwright/issues/179)) ([fb26650](https://github.com/DumiFlex/watchwright/commit/fb26650cd674331f058499224d3155612eab1348))
* serve --background starts the server with no window ([#165](https://github.com/DumiFlex/watchwright/issues/165)) ([2cec985](https://github.com/DumiFlex/watchwright/commit/2cec985c417ee4013e03db3f9cc9e480d42145a0))
* share links and a public dashboard ([#173](https://github.com/DumiFlex/watchwright/issues/173)) ([cdce85d](https://github.com/DumiFlex/watchwright/commit/cdce85dd655ef857cffdbf73c2393f6ba3c6ee47))
* show how much room each run takes, and warn when the drive runs low ([#163](https://github.com/DumiFlex/watchwright/issues/163)) ([6404f2d](https://github.com/DumiFlex/watchwright/commit/6404f2d9061df71975c112e009d044ef1a136bb9))
* sign-in page, invitations, users and tokens in the web app ([#170](https://github.com/DumiFlex/watchwright/issues/170)) ([16ce29e](https://github.com/DumiFlex/watchwright/commit/16ce29e3700c06491b59ac8e5f737be6cb26cf59))
* single sign-on with OpenID Connect or a trusted proxy header ([#172](https://github.com/DumiFlex/watchwright/issues/172)) ([fc359cc](https://github.com/DumiFlex/watchwright/commit/fc359ccd7606211569e6afca5e74cc48185eb5e6))
* the runs list shows a pack's dashboard when filtered to it ([#185](https://github.com/DumiFlex/watchwright/issues/185)) ([b7a060f](https://github.com/DumiFlex/watchwright/commit/b7a060fe0259426feb43d8509a1827e7db0d687b))
* upload and download packs as .zip ([#177](https://github.com/DumiFlex/watchwright/issues/177)) ([b53f7c6](https://github.com/DumiFlex/watchwright/commit/b53f7c64d0e66cdd60962ac16f3cb353f066045b))
* watchwright login and per-user MCP settings for servers with login on ([#171](https://github.com/DumiFlex/watchwright/issues/171)) ([e56d8e3](https://github.com/DumiFlex/watchwright/commit/e56d8e38e27b400cd637d97e963190ab24178d21))


### Bug Fixes

* copy share links again from the list ([#174](https://github.com/DumiFlex/watchwright/issues/174)) ([f9f8e71](https://github.com/DumiFlex/watchwright/commit/f9f8e71c0f650044f1b8c88c97dfc0c3b5bad7c5))
* drop Firefox's one-frame tile flashes from the live view and videos ([#178](https://github.com/DumiFlex/watchwright/issues/178)) ([49d7278](https://github.com/DumiFlex/watchwright/commit/49d7278bc6afba8abf9454e3fcbfbd8092947bd8))
* harden long runs: Windows-safe test ids, tabs closed between tests, log cap, safer files, signals, CLI timeout ([#159](https://github.com/DumiFlex/watchwright/issues/159)) ([1050b01](https://github.com/DumiFlex/watchwright/commit/1050b01dc0953b811afbee1eded6058fa6936180))
* keep the server up when a test leaves a promise unawaited ([#155](https://github.com/DumiFlex/watchwright/issues/155)) ([b47e500](https://github.com/DumiFlex/watchwright/commit/b47e50047fa444faf062b19983b1e3a5bf810849))
* mask secrets in kept traces ([#157](https://github.com/DumiFlex/watchwright/issues/157)) ([6507773](https://github.com/DumiFlex/watchwright/commit/65077733861246b42b35eeefb8cd1399bf28264b))
* open a run's log at once, and its live picture before the log ([#153](https://github.com/DumiFlex/watchwright/issues/153)) ([081c9cd](https://github.com/DumiFlex/watchwright/commit/081c9cd358cdca293e4aa74eb30a3e2e686f9d4d))
* read a waited-on run once, not after every event ([#156](https://github.com/DumiFlex/watchwright/issues/156)) ([6ca9429](https://github.com/DumiFlex/watchwright/commit/6ca9429ea900cff2d1dafdfaa3126d7022ab4552))
* self-hosting sign-off in the sandbox, and a homelab checklist ([#180](https://github.com/DumiFlex/watchwright/issues/180)) ([857587b](https://github.com/DumiFlex/watchwright/commit/857587b34b20013b655ef85a59955042e9360c1b))
* **web:** open the editor's run dock without replaying the run's log ([#158](https://github.com/DumiFlex/watchwright/issues/158)) ([69b2395](https://github.com/DumiFlex/watchwright/commit/69b23957cae53c52b79ff365e6d6e6e617f701ac))


### Performance

* patch the run page from attempt events instead of fetching the whole run ([#167](https://github.com/DumiFlex/watchwright/issues/167)) ([f61c86c](https://github.com/DumiFlex/watchwright/commit/f61c86c7716347c764cec0bf93ce8472ca756dff))

## [0.10.0](https://github.com/DumiFlex/watchwright/compare/v0.9.3...v0.10.0) (2026-10-29)


### Features

* open a run's page at the tail of a long log ([#148](https://github.com/DumiFlex/watchwright/issues/148)) ([552a259](https://github.com/DumiFlex/watchwright/commit/552a259719a724e2c6100bbe11d98070d1a425df))
* **web:** a list of the sections on the Settings page ([#147](https://github.com/DumiFlex/watchwright/issues/147)) ([c49cfe5](https://github.com/DumiFlex/watchwright/commit/c49cfe5120bb3b2f26bfdfd43b43a799023d2e19))
* **web:** compare only the tests that differ, with a search ([#146](https://github.com/DumiFlex/watchwright/issues/146)) ([f242a60](https://github.com/DumiFlex/watchwright/commit/f242a60281e85ca8a6dc36df6eb25a4d953332ee))
* **web:** fold the runs chart away until asked for ([#149](https://github.com/DumiFlex/watchwright/issues/149)) ([af2adc0](https://github.com/DumiFlex/watchwright/commit/af2adc053e89fb25c118e68adb3f536d8ebccc68))
* **web:** keep the review in view beside the steps and shots on the attempt page ([#143](https://github.com/DumiFlex/watchwright/issues/143)) ([d390ef3](https://github.com/DumiFlex/watchwright/commit/d390ef3fd01031f5c4c48fb8baabd99ca6713806))
* **web:** pack Tests tab for big packs: sticky finder, one-line rows, foldable sections ([#144](https://github.com/DumiFlex/watchwright/issues/144)) ([6801657](https://github.com/DumiFlex/watchwright/commit/680165734e40275de72f38c5a8da76c76ea3a4a1))


### Bug Fixes

* compare a run with the last run of the same tests and keep Since the last run short ([#138](https://github.com/DumiFlex/watchwright/issues/138)) ([1d6bbf6](https://github.com/DumiFlex/watchwright/commit/1d6bbf683596f97941c2f402ebefba21a97960e3))
* **web:** fold a long test description on the attempt page, and say a queued run waits ([#141](https://github.com/DumiFlex/watchwright/issues/141)) ([3b91ee8](https://github.com/DumiFlex/watchwright/commit/3b91ee8c1d0133c78cb7dfa16a0f737135503478))
* **web:** keep the running test in view in a live run's queue ([#137](https://github.com/DumiFlex/watchwright/issues/137)) ([68c0181](https://github.com/DumiFlex/watchwright/commit/68c0181aa150d14095873ce2a9139d4eb2376e52))
* **web:** keep the top bar inside the window at every width ([#135](https://github.com/DumiFlex/watchwright/issues/135)) ([d52cf55](https://github.com/DumiFlex/watchwright/commit/d52cf5530d27f26f437efa629aa658e2a74c0647))
* **web:** search and filter a run's results, and keep the attempts in view on a phone ([#139](https://github.com/DumiFlex/watchwright/issues/139)) ([8d24a3e](https://github.com/DumiFlex/watchwright/commit/8d24a3ee038222abf2f7c2c97a8c299111b5cec1))
* **web:** two stat tiles a row on a phone so the runs list starts on the first screen ([#140](https://github.com/DumiFlex/watchwright/issues/140)) ([e46f17d](https://github.com/DumiFlex/watchwright/commit/e46f17d321e99a456e465c5b6c1d61131905a0bc))

## [0.9.3](https://github.com/DumiFlex/watchwright/compare/v0.9.2...v0.9.3) (2026-10-29)


### Bug Fixes

* keep Start run in sight on the New run page ([#132](https://github.com/DumiFlex/watchwright/issues/132)) ([e457146](https://github.com/DumiFlex/watchwright/commit/e457146a14e0f848a5278a33348a3478eb491f7a))

## [0.9.2](https://github.com/DumiFlex/watchwright/compare/v0.9.1...v0.9.2) (2026-10-29)


### Bug Fixes

* corner step captions and a rewind player (release 0.9.2) ([7240e1f](https://github.com/DumiFlex/watchwright/commit/7240e1fe886c0b2fef5dd08a5d0774003ab99e6b))
* show step captions in a corner and play the live rewind like a video ([#128](https://github.com/DumiFlex/watchwright/issues/128)) ([8ae53a5](https://github.com/DumiFlex/watchwright/commit/8ae53a513e709c4a15e5d8e85914d8483e8caf57))

## [0.9.1](https://github.com/DumiFlex/watchwright/compare/v0.9.0...v0.9.1) (2026-10-29)


### Bug Fixes

* hide console windows of browsers and ffmpeg on Windows ([#124](https://github.com/DumiFlex/watchwright/issues/124)) ([d50dae0](https://github.com/DumiFlex/watchwright/commit/d50dae099133d39d430f4028d39a29d2b7c6ecd9))
* hide console windows of browsers and ffmpeg on Windows ([#125](https://github.com/DumiFlex/watchwright/issues/125)) ([087174f](https://github.com/DumiFlex/watchwright/commit/087174fdd76ecb3a5c9d132cdbb37a1463f06603))

## [0.9.0](https://github.com/DumiFlex/watchwright/compare/v0.8.0...v0.9.0) (2026-10-29)


### Features

* About section with support buttons in the web app and docs site ([99cc35f](https://github.com/DumiFlex/watchwright/commit/99cc35f8a9ee56c019dcb3faef536806d89f6bb7))
* add an About section with support buttons to the web app and docs site ([#118](https://github.com/DumiFlex/watchwright/issues/118)) ([ffce61c](https://github.com/DumiFlex/watchwright/commit/ffce61c134563efd742de534ef19497b1bf74852))

## [0.8.0](https://github.com/DumiFlex/watchwright/compare/v0.7.0...v0.8.0) (2026-10-29)


### Features

* one-command demo and a why-Watchwright pitch ([#113](https://github.com/DumiFlex/watchwright/issues/113)) ([4b04a93](https://github.com/DumiFlex/watchwright/commit/4b04a939ad514be206c4513a936fa9ccf80951cd))
* one-command demo, pack page tabs and test search ([e94670e](https://github.com/DumiFlex/watchwright/commit/e94670ea445f1cf81d62105d2798e2af7abbaaf8))
* pack page README tab, test search and filters ([#115](https://github.com/DumiFlex/watchwright/issues/115)) ([8e7bcfb](https://github.com/DumiFlex/watchwright/commit/8e7bcfb36af82d4c92c745aaf7eed0e32efaece4))

## [0.7.0](https://github.com/DumiFlex/watchwright/compare/v0.6.0...v0.7.0) (2026-10-28)


### Features

* alerts to ntfy, Discord, Slack or a webhook ([#103](https://github.com/DumiFlex/watchwright/issues/103)) ([5233da2](https://github.com/DumiFlex/watchwright/commit/5233da285b426d4b957db2cfa5c92dd3afc26d0c))
* core groundwork for new capabilities and npm publishing ([7d42e3c](https://github.com/DumiFlex/watchwright/commit/7d42e3c38991af85ad15588099b08829717fa96a))
* job kinds can add items to a running run ([#93](https://github.com/DumiFlex/watchwright/issues/93)) ([7e858aa](https://github.com/DumiFlex/watchwright/commit/7e858aaa31af8b1ec0f9c910abfc5f30567b389b))
* plugins bring their pages, and the web app builds its menu from them ([#95](https://github.com/DumiFlex/watchwright/issues/95)) ([f899b9a](https://github.com/DumiFlex/watchwright/commit/f899b9a5f9ee9703bba1df41df2da0684e834d8f))
* saved sign-ins, so runs can start signed in ([#98](https://github.com/DumiFlex/watchwright/issues/98)) ([40105aa](https://github.com/DumiFlex/watchwright/commit/40105aa971c627ba51104f75299ce9749a1e101d))
* schedules: runs that start by themselves ([#101](https://github.com/DumiFlex/watchwright/issues/101)) ([2e6f83c](https://github.com/DumiFlex/watchwright/commit/2e6f83ce5801571d53faa2469835247925be8947))
* secrets for tests, set on Settings and masked everywhere ([#97](https://github.com/DumiFlex/watchwright/issues/97)) ([1826ab4](https://github.com/DumiFlex/watchwright/commit/1826ab4e130bb471b1de6927e4c5a0cf20c50a34))


### Bug Fixes

* --base-url, local times and a missing-browser hint in the CLI ([#110](https://github.com/DumiFlex/watchwright/issues/110)) ([ffd6b18](https://github.com/DumiFlex/watchwright/commit/ffd6b184a6cc79caf7c41c62ed7a08797ab0c4da))
* approvals never show a secret's value ([#104](https://github.com/DumiFlex/watchwright/issues/104)) ([507f8d0](https://github.com/DumiFlex/watchwright/commit/507f8d0d7421cd64c5954ce95d67c6244d52ded6))
* render GitHub Markdown and safe HTML in the Markdown preview ([#99](https://github.com/DumiFlex/watchwright/issues/99)) ([3b2c39d](https://github.com/DumiFlex/watchwright/commit/3b2c39d0f023227d01fe5866b71564095da31182))


### Refactoring

* job kinds come from plugins, with their own helpers, outcome rules and labels ([#92](https://github.com/DumiFlex/watchwright/issues/92)) ([3895662](https://github.com/DumiFlex/watchwright/commit/38956627b4e1ff85f484b0538560ee451277720b))

## [0.6.0](https://github.com/DumiFlex/watchwright/compare/v0.5.0...v0.6.0) (2026-10-28)


### Features

* save a test's own files, preview Markdown files, put files in the zip export ([#89](https://github.com/DumiFlex/watchwright/issues/89)) ([ca0c9cd](https://github.com/DumiFlex/watchwright/commit/ca0c9cd8516cfde3ad577f118c5eecaec0f379a8))

## [0.5.0](https://github.com/DumiFlex/watchwright/compare/v0.4.0...v0.5.0) (2026-10-28)


### Features

* a CLI for agents and scripts: status, run, wait, results and a command per action ([#77](https://github.com/DumiFlex/watchwright/issues/77)) ([172af3c](https://github.com/DumiFlex/watchwright/commit/172af3c469eb71e75a540eaad52f67319593feca))
* agents ask for approval on the web page before deleting anything ([#78](https://github.com/DumiFlex/watchwright/issues/78)) ([29423d5](https://github.com/DumiFlex/watchwright/commit/29423d5a84c61e913bc563d1cc70e0d09c794680))
* agents explore a site in a recording session before writing a test ([#80](https://github.com/DumiFlex/watchwright/issues/80)) ([296fd47](https://github.com/DumiFlex/watchwright/commit/296fd4791f61cc126dd832b742a261df245c9f13))
* an MCP server for agents, over HTTP and stdio ([#79](https://github.com/DumiFlex/watchwright/issues/79)) ([cecfca1](https://github.com/DumiFlex/watchwright/commit/cecfca1ce0adedf42a24c1e5a1686ace1aa73190))
* the agent skill, init-agent and an Agents section in Settings ([#81](https://github.com/DumiFlex/watchwright/issues/81)) ([deb6f9a](https://github.com/DumiFlex/watchwright/commit/deb6f9a2df019cbe44a42e116865cd0e8730e48d))


### Bug Fixes

* findings from the step 5 check on Windows ([#83](https://github.com/DumiFlex/watchwright/issues/83)) ([5e9ea39](https://github.com/DumiFlex/watchwright/commit/5e9ea39e63470b582700a391b25678a8a50b9ca0))
* give agents the server's real page address, and accept refs inside frames ([#82](https://github.com/DumiFlex/watchwright/issues/82)) ([12720a3](https://github.com/DumiFlex/watchwright/commit/12720a3502ea33af3ed772d990751c4867613726))

## [0.4.0](https://github.com/DumiFlex/watchwright/compare/v0.3.0...v0.4.0) (2026-10-28)


### Features

* a Stop Watchwright button in Settings ([#59](https://github.com/DumiFlex/watchwright/issues/59)) ([41c2c0c](https://github.com/DumiFlex/watchwright/commit/41c2c0c5a2c9af8311ade1cb0ea1cd79965b8433))
* add packs without typing paths: folder browser, path completion, find packs, locate and remove ([#43](https://github.com/DumiFlex/watchwright/issues/43)) ([983d8ec](https://github.com/DumiFlex/watchwright/commit/983d8ece32be41e69bb2f10a58f12a5ff09ef852))
* each test's recent attempts on the pack page, with flaky tests marked ([#62](https://github.com/DumiFlex/watchwright/issues/62)) ([e39bbd5](https://github.com/DumiFlex/watchwright/commit/e39bbd5c533abdef1fb4bddc5a10a83b642db265))
* edit packs in the web app: files, a code editor with YAML hints, a Steps view and Run this test ([#53](https://github.com/DumiFlex/watchwright/issues/53)) ([51659ae](https://github.com/DumiFlex/watchwright/commit/51659ae2f10b29734b3c7dd65565f245745bfb95))
* Markdown preview in the editor and READMEs on pack pages ([#55](https://github.com/DumiFlex/watchwright/issues/55)) ([1540607](https://github.com/DumiFlex/watchwright/commit/15406076b36b51ca4ab936ab2a739f7c76df3369))
* pack images and a cursor-following side by side in the Markdown preview ([#58](https://github.com/DumiFlex/watchwright/issues/58)) ([7864439](https://github.com/DumiFlex/watchwright/commit/786443976b0c1ec4795c9d786ed25396f0ba7289))
* pack pieces for real-world packs: attempt and collector hooks, waitUntil, child caps and several parents, h.skip, run info, test descriptions, choice labels, Files tab ([#41](https://github.com/DumiFlex/watchwright/issues/41)) ([8958f70](https://github.com/DumiFlex/watchwright/commit/8958f707f0e914d8b05a7bf840a4ae010182ef3a))
* record tests by clicking on the live view, with other targets and the spot clicked ([#54](https://github.com/DumiFlex/watchwright/issues/54)) ([68a2412](https://github.com/DumiFlex/watchwright/commit/68a24122def0b58eff1fb0d89d4d6fee68b11745))
* run again, run labels, presets, and a New run that starts from your latest run ([#47](https://github.com/DumiFlex/watchwright/issues/47)) ([0fecaa8](https://github.com/DumiFlex/watchwright/commit/0fecaa88711a19c543bb2470a7a524daea1cc5b5))
* run tools: add tests to a running run, rewind the live view, step timeline, add to review, changes since the last run ([#44](https://github.com/DumiFlex/watchwright/issues/44)) ([cc16aea](https://github.com/DumiFlex/watchwright/commit/cc16aea51c591caa9398289477d7ae387f77fa79))
* runs at a glance: headline numbers and attempts per day on the runs page ([#63](https://github.com/DumiFlex/watchwright/issues/63)) ([148ad63](https://github.com/DumiFlex/watchwright/commit/148ad63bcaa40219c9d3064c6f529397b3b817a5))
* settings page, open files in your editor, starter packs ([#45](https://github.com/DumiFlex/watchwright/issues/45)) ([28942b3](https://github.com/DumiFlex/watchwright/commit/28942b34d709b5625ddeeb9ae7185e564d580e22))
* watch runs from the tab title, notifications and run shortcuts; find packs, runs and tests ([#48](https://github.com/DumiFlex/watchwright/issues/48)) ([530740a](https://github.com/DumiFlex/watchwright/commit/530740a0fb26d9c6331c52b9d853a8cec43578af))
* **web:** a filmstrip of the attempt's video, and each step's before and after ([#68](https://github.com/DumiFlex/watchwright/issues/68)) ([c5c7d55](https://github.com/DumiFlex/watchwright/commit/c5c7d55461c44dd4f6121356a4a994d6ef4c1450))
* **web:** a log viewer with search, level toggles, follow and links to lines ([#69](https://github.com/DumiFlex/watchwright/issues/69)) ([8dca000](https://github.com/DumiFlex/watchwright/commit/8dca000e3d69ee30c3691d44382310ee537b3ba2))
* **web:** compare two screenshots side by side, as a wipe or as an overlay ([#66](https://github.com/DumiFlex/watchwright/issues/66)) ([24e5684](https://github.com/DumiFlex/watchwright/commit/24e56843b9b9ae41ab4a52ab9a830b7ae8c0aa86))
* **web:** empty states that say what to do next, and loading skeletons ([#61](https://github.com/DumiFlex/watchwright/issues/61)) ([67fc15e](https://github.com/DumiFlex/watchwright/commit/67fc15e62803f81ced467d9e3122046d06595fa6))
* YAML tests and pack.yaml, a YAML starter, convert to code, and a TodoMVC example pack ([#52](https://github.com/DumiFlex/watchwright/issues/52)) ([a60a312](https://github.com/DumiFlex/watchwright/commit/a60a312c24331d9a5329bfb35d9047e26b890c11))


### Bug Fixes

* a run takes a test file saved in the editor while it runs, and the Record dialog fits short windows ([#65](https://github.com/DumiFlex/watchwright/issues/65)) ([3b53c39](https://github.com/DumiFlex/watchwright/commit/3b53c39e0a932f8fd2f1fd8b36bab7a9dc65959e))
* image viewer zoom, tooltips inside dialogs, page scroll behind dialogs and the video after full screen ([#46](https://github.com/DumiFlex/watchwright/issues/46)) ([63ea58f](https://github.com/DumiFlex/watchwright/commit/63ea58ff99df720e31aed3668547505977507c8b))
* one Browse button to add or find packs, and step 4 signed off ([#71](https://github.com/DumiFlex/watchwright/issues/71)) ([9eeef41](https://github.com/DumiFlex/watchwright/commit/9eeef414ae7bf17dbec0ca64fcd8ce10b067e193))
* outline the element under the pointer while recording, and size icon buttons like the others ([#56](https://github.com/DumiFlex/watchwright/issues/56)) ([8341bdc](https://github.com/DumiFlex/watchwright/commit/8341bdc3a43d4f6fe48cbf169299cf59693ac57d))
* **web:** open the timeline zoomed in far enough for whole step labels ([#67](https://github.com/DumiFlex/watchwright/issues/67)) ([7aef6b6](https://github.com/DumiFlex/watchwright/commit/7aef6b6adcef661d1d762b530cba62a1b54c8f78))
* **web:** smooth video timeline that stays readable with many steps ([#57](https://github.com/DumiFlex/watchwright/issues/57)) ([89c17c2](https://github.com/DumiFlex/watchwright/commit/89c17c253541a61e3f3d558b07f897e45754a03b))
* **web:** video controls move the timeline, edge scrolling while dragging, menus in full screen ([#64](https://github.com/DumiFlex/watchwright/issues/64)) ([5667446](https://github.com/DumiFlex/watchwright/commit/56674467a3fdb7658967816e8c26ddc084c06bb1))

## [0.3.0](https://github.com/DumiFlex/watchwright/compare/v0.2.0...v0.3.0) (2026-10-27)


### Features

* compare runs side by side and export them as Markdown or zip ([#35](https://github.com/DumiFlex/watchwright/issues/35)) ([827b126](https://github.com/DumiFlex/watchwright/commit/827b126a427b13656ca05ced01e274d7c3f2dab4))
* live run queue edits and marks ([#27](https://github.com/DumiFlex/watchwright/issues/27)) ([f366197](https://github.com/DumiFlex/watchwright/commit/f36619721b8b5697e43e835ee9f330c2bbcca3b8))
* review rubrics, scoring and a results grid ([#31](https://github.com/DumiFlex/watchwright/issues/31)) ([bff13ec](https://github.com/DumiFlex/watchwright/commit/bff13ec7c2ba225445c26eee69b94e9fd7eaf275))
* **web:** attempt page with image viewer, video player and trace viewer ([#29](https://github.com/DumiFlex/watchwright/issues/29)) ([69c736a](https://github.com/DumiFlex/watchwright/commit/69c736ac724d5e52b7dcd689909511fb08eec28d))
* **web:** code view, diff view, JSON tree and check tree ([#32](https://github.com/DumiFlex/watchwright/issues/32)) ([ab58cf8](https://github.com/DumiFlex/watchwright/commit/ab58cf8af04be3ad2e78fcf27eed3178bb1620b2))
* **web:** command palette, side drawer, breadcrumbs and key hints ([#33](https://github.com/DumiFlex/watchwright/issues/33)) ([8781895](https://github.com/DumiFlex/watchwright/commit/87818953785f8aea329523946892c7eead19b040))
* **web:** data table, date range picker and toasts ([#26](https://github.com/DumiFlex/watchwright/issues/26)) ([4b658c3](https://github.com/DumiFlex/watchwright/commit/4b658c3dd6e6edb031b3af3d593c34dafb6d8c0a))
* **web:** Lucide icons instead of hand-drawn ones ([#30](https://github.com/DumiFlex/watchwright/issues/30)) ([bb667ff](https://github.com/DumiFlex/watchwright/commit/bb667fff05a7052c6da410d5a412fba80b127223))
* **web:** new run page with planned order and run options ([#25](https://github.com/DumiFlex/watchwright/issues/25)) ([a587b51](https://github.com/DumiFlex/watchwright/commit/a587b51fe11a71e818ff8fbe34bc23d9e9a77de6))
* **web:** popup placement, multi-select and resizable text area ([#24](https://github.com/DumiFlex/watchwright/issues/24)) ([e5bd5c4](https://github.com/DumiFlex/watchwright/commit/e5bd5c4f034dafef7506df0957fb8acd154848c6))
* **web:** runs and packs pages, navigation and run delete ([#23](https://github.com/DumiFlex/watchwright/issues/23)) ([694e197](https://github.com/DumiFlex/watchwright/commit/694e197bfc79d15eb7d59cc8f3c9a9674848eda9))
* **web:** split panes, timeline scrubber and reorderable list ([#28](https://github.com/DumiFlex/watchwright/issues/28)) ([66f0203](https://github.com/DumiFlex/watchwright/commit/66f0203206fa18755708ca657da92fcddf5c8b77))
* **web:** stat tiles, bar chart, sparklines and loading placeholders ([#34](https://github.com/DumiFlex/watchwright/issues/34)) ([f3b45a3](https://github.com/DumiFlex/watchwright/commit/f3b45a346abd79eb968b9f22b2776d78f4e2a778))


### Bug Fixes

* step 2 sign-off fixes from the Firefox run ([#36](https://github.com/DumiFlex/watchwright/issues/36)) ([11073aa](https://github.com/DumiFlex/watchwright/commit/11073aa6bab57afa5f3ad8357183086a52dc1995))

## [0.2.0](https://github.com/DumiFlex/watchwright/compare/v0.1.0...v0.2.0) (2026-10-27)


### Features

* step 1 run engine, packs, live view and HTTP API ([#14](https://github.com/DumiFlex/watchwright/issues/14)) ([82567a6](https://github.com/DumiFlex/watchwright/commit/82567a6398fed867113de499cb9570af5e8a894c))
* **web:** Movement design and theme picker ([#12](https://github.com/DumiFlex/watchwright/issues/12)) ([0fd99ab](https://github.com/DumiFlex/watchwright/commit/0fd99abc62c129e24f1041f55c1a632eaf9a4658))
* **web:** themed checkbox and select instead of browser controls ([#15](https://github.com/DumiFlex/watchwright/issues/15)) ([64491de](https://github.com/DumiFlex/watchwright/commit/64491de7792b290b579db00364e5624fafdbafcf))
* **web:** themed control kit for every browser control ([#16](https://github.com/DumiFlex/watchwright/issues/16)) ([a14dfc2](https://github.com/DumiFlex/watchwright/commit/a14dfc25d4ec607262fabc6c2042d9fa9820fc33))

## 0.1.0 (2026-10-26)


### Features

* project skeleton and step 1 plan ([#1](https://github.com/DumiFlex/watchwright/issues/1)) ([b9157ee](https://github.com/DumiFlex/watchwright/commit/b9157ee2d3930822046473d54b7245b69fc309bb))

## Changelog
