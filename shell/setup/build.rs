//! The installer's icon and version, and the app's file for it: STORM_APP, made before (scripts/shell-build.mjs).
fn main() {
    println!("cargo:rerun-if-env-changed=STORM_VERSION");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("windows") {
        return;
    }
    println!("cargo:rerun-if-env-changed=STORM_APP");
    let app = std::env::var("STORM_APP").unwrap_or_default();
    if app.is_empty() {
        // For whoever only checks the code.
        let none = format!("{}/none", std::env::var("OUT_DIR").unwrap());
        std::fs::write(&none, "").unwrap();
        println!("cargo:rustc-env=STORM_APP={none}");
    } else {
        println!("cargo:rerun-if-changed={app}");
        println!("cargo:rustc-env=STORM_APP={app}");
    }
    println!("cargo:rerun-if-changed=../app/app.manifest");
    let version = std::env::var("STORM_VERSION").unwrap_or("0.0.0".into());
    let mut parts = version.split(['-', '+']).next().unwrap_or("").split('.').map(|n| n.parse::<u64>().unwrap_or(0));
    let number = (0..4).fold(0, |v, _| v << 16 | parts.next().unwrap_or(0));
    let mut r = winresource::WindowsResource::new();
    r.set_icon("../../desktop/resources/icon.ico")
        .set_manifest_file("../app/app.manifest")
        .set_version_info(winresource::VersionInfo::FILEVERSION, number)
        .set_version_info(winresource::VersionInfo::PRODUCTVERSION, number)
        .set("ProductName", "Storm Central")
        .set("FileDescription", "Storm Central Setup")
        .set("ProductVersion", &version)
        .set("FileVersion", &version)
        .set("CompanyName", "KingCreeper531")
        .set("LegalCopyright", "© 2026 KingCreeper531 · MIT License")
        .set("OriginalFilename", "StormCentral-Setup.exe");
    r.compile().expect("the program's icon and version");
}
