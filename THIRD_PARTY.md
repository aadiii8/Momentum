# Third-party notices

The application and browser extension include third-party components under their own terms. The release script generates `THIRD-PARTY-NOTICES.txt` from the locked npm packages and Windows Cargo dependency graph. The installer, portable folder and extension archive include this file. The list includes build dependencies and version-specific source links, including for unmodified MPL-2.0 components. Keep the notices with distributed copies.

The source packages for the following dependencies omit license files. The notice generator uses the matching upstream texts for [alloc-stdlib](https://github.com/dropbox/rust-alloc-no-stdlib/blob/0a81fd6928ea3b33c8cd484aa4575d50ffb98012/LICENSE) and [webview2-rs](https://github.com/wravery/webview2-rs/blob/edc2caf886175ccaebe86078c9cfe1ae2a187328/LICENSE). The selectors crate uses the MPL-2.0 text distributed with cssparser.

WebView2 is a separately installed Microsoft runtime. The NSIS installer uses Tauri's Windows packaging tools. Review redistribution obligations, including the runtime and installer components, before publishing. No project license is granted by these notices.
