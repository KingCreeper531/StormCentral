//! Windows: the icon, the version and what the program says about itself (app.manifest).
fn main() {
    println!("cargo:rerun-if-env-changed=STORM_VERSION");
    println!("cargo:rerun-if-env-changed=STORMCENTRAL_URL");
    println!("cargo:rerun-if-env-changed=STORMCENTRAL_BACKUP_URL");
    println!("cargo:rerun-if-env-changed=GITHUB_REPOSITORY");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("windows") {
        return;
    }
    println!("cargo:rerun-if-changed=app.manifest");
    let version = std::env::var("STORM_VERSION").unwrap_or("0.0.0".into());
    let mut parts = version.split(['-', '+']).next().unwrap_or("").split('.').map(|n| n.parse::<u64>().unwrap_or(0));
    let number = (0..4).fold(0, |v, _| v << 16 | parts.next().unwrap_or(0));
    let mut r = winresource::WindowsResource::new();
    r.set_icon("../../desktop/resources/icon.ico")
        .set_manifest_file("app.manifest")
        .set_version_info(winresource::VersionInfo::FILEVERSION, number)
        .set_version_info(winresource::VersionInfo::PRODUCTVERSION, number)
        .set("ProductName", "Storm Central")
        .set("FileDescription", "Storm Central")
        .set("ProductVersion", &version)
        .set("FileVersion", &version)
        .set("CompanyName", "KingCreeper531")
        .set("LegalCopyright", "© 2026 KingCreeper531 · MIT License")
        .set("OriginalFilename", "StormCentral.exe");
    r.compile().expect("the program's icon and version");
}
