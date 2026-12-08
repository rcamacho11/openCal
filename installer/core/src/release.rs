//! The newest openCal image on GitHub (page 18, steps 2 and 3).
//!
//! `make image` attaches `opencal-<version>.img.xz` and `opencal-<version>.img.xz.sha256` to each
//! release (docs/deployment.md). Downloads are only taken from GitHub, over https.

use serde::{Deserialize, Serialize};

pub const LATEST_URL: &str = "https://api.github.com/repos/rcamacho11/opencal/releases/latest";

/// Hosts a release asset may be downloaded from: GitHub, and where GitHub redirects downloads.
const ALLOWED_HOSTS: [&str; 3] =
    ["github.com", "objects.githubusercontent.com", "release-assets.githubusercontent.com"];

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Release {
    pub version: String,
    /// The .img.xz size in bytes, for "a 1.1 GB download".
    pub size: u64,
    #[serde(skip)]
    pub image_name: String,
    #[serde(skip)]
    pub image_url: String,
    #[serde(skip)]
    pub sha256_url: String,
}

#[derive(Deserialize)]
struct GhRelease {
    tag_name: String,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    prerelease: bool,
    assets: Vec<GhAsset>,
}

#[derive(Deserialize)]
struct GhAsset {
    name: String,
    browser_download_url: String,
    size: u64,
}

/// Whether a download URL is https on GitHub.
pub fn allowed_url(url: &str) -> bool {
    let Some(rest) = url.strip_prefix("https://") else { return false };
    let host = rest.split(['/', '?', '#']).next().unwrap_or("");
    ALLOWED_HOSTS.contains(&host)
}

/// The image and its checksum from GitHub's "latest release" answer, or None if it has none.
pub fn parse_release(json: &str) -> Option<Release> {
    let r: GhRelease = serde_json::from_str(json).ok()?;
    if r.draft || r.prerelease {
        return None;
    }
    let version = r.tag_name.trim_start_matches('v').to_string();
    let image_name = format!("opencal-{version}.img.xz");
    let sum_name = format!("{image_name}.sha256");
    let image = r.assets.iter().find(|a| a.name == image_name)?;
    let sum = r.assets.iter().find(|a| a.name == sum_name)?;
    if !allowed_url(&image.browser_download_url) || !allowed_url(&sum.browser_download_url) {
        return None;
    }
    Some(Release {
        version,
        size: image.size,
        image_name,
        image_url: image.browser_download_url.clone(),
        sha256_url: sum.browser_download_url.clone(),
    })
}

/// The SHA-256 in a `sha256sum` line ("<hex>  <name>") or a bare hex digest. When the line
/// names a file, it must be `file_name`.
pub fn parse_sha256(text: &str, file_name: &str) -> Option<[u8; 32]> {
    for line in text.lines() {
        let mut parts = line.split_whitespace();
        let Some(hex_part) = parts.next() else { continue };
        if let Some(name) = parts.next() {
            if name.trim_start_matches('*') != file_name {
                continue;
            }
        }
        let bytes = hex::decode(hex_part).ok()?;
        return bytes.try_into().ok();
    }
    None
}

/// Whether a picked file looks like an openCal image: `opencal-<something>.img.xz`.
pub fn image_file_name_ok(name: &str) -> bool {
    name.starts_with("opencal-") && name.ends_with(".img.xz") && name.len() > "opencal-.img.xz".len()
}

#[cfg(test)]
mod tests {
    use super::*;

    const ANSWER: &str = r#"{
      "tag_name": "v1.2.0", "draft": false, "prerelease": false,
      "assets": [
        {"name": "opencal-1.2.0.img.xz", "size": 1134000000,
         "browser_download_url": "https://github.com/rcamacho11/opencal/releases/download/v1.2.0/opencal-1.2.0.img.xz"},
        {"name": "opencal-1.2.0.img.xz.sha256", "size": 85,
         "browser_download_url": "https://github.com/rcamacho11/opencal/releases/download/v1.2.0/opencal-1.2.0.img.xz.sha256"},
        {"name": "opencal-20261207.tar.gz", "size": 1, "browser_download_url": "https://github.com/x"}
      ]}"#;

    #[test]
    fn finds_the_image_and_its_checksum() {
        let r = parse_release(ANSWER).unwrap();
        assert_eq!(r.version, "1.2.0");
        assert_eq!(r.size, 1_134_000_000);
        assert!(r.image_url.ends_with("/opencal-1.2.0.img.xz"));
        assert!(r.sha256_url.ends_with(".sha256"));
    }

    #[test]
    fn shows_only_the_version_and_size_to_the_page() {
        let json = serde_json::to_string(&parse_release(ANSWER).unwrap()).unwrap();
        assert_eq!(json, r#"{"version":"1.2.0","size":1134000000}"#);
    }

    #[test]
    fn needs_both_files() {
        let no_sum = ANSWER.replace("opencal-1.2.0.img.xz.sha256", "notes.txt");
        assert!(parse_release(&no_sum).is_none());
        assert!(parse_release(r#"{"tag_name":"v1","assets":[]}"#).is_none());
        assert!(parse_release("not json").is_none());
    }

    #[test]
    fn skips_drafts_and_prereleases() {
        assert!(parse_release(&ANSWER.replace(r#""prerelease": false"#, r#""prerelease": true"#)).is_none());
    }

    #[test]
    fn downloads_only_from_github_over_https() {
        assert!(allowed_url("https://github.com/a/b"));
        assert!(allowed_url("https://objects.githubusercontent.com/x?y"));
        assert!(!allowed_url("http://github.com/a"));
        assert!(!allowed_url("https://github.com.evil.example/a"));
        assert!(!allowed_url("https://evil.example/github.com"));
        let moved = ANSWER.replace("https://github.com/rcamacho11", "https://evil.example");
        assert!(parse_release(&moved).is_none());
    }

    #[test]
    fn follows_githubs_redirect_for_release_downloads() {
        // github.com/<repo>/releases/download/... answers 302 to this host.
        assert!(allowed_url("https://release-assets.githubusercontent.com/github-production-release-asset/1/2?sp=r"));
        assert!(!allowed_url("https://release-assets.githubusercontent.com.evil.example/x"));
    }

    #[test]
    fn reads_a_checksum_line() {
        let hex = "ab".repeat(32);
        assert_eq!(parse_sha256(&format!("{hex}  opencal-1.2.0.img.xz\n"), "opencal-1.2.0.img.xz"), Some([0xab; 32]));
        assert_eq!(parse_sha256(&format!("{hex} *opencal-1.2.0.img.xz"), "opencal-1.2.0.img.xz"), Some([0xab; 32]));
        assert_eq!(parse_sha256(&hex, "opencal-1.2.0.img.xz"), Some([0xab; 32]));
        assert_eq!(parse_sha256(&format!("{hex}  other.img.xz"), "opencal-1.2.0.img.xz"), None);
        assert_eq!(parse_sha256("xyz  opencal-1.2.0.img.xz", "opencal-1.2.0.img.xz"), None);
        assert_eq!(parse_sha256("abcd  opencal-1.2.0.img.xz", "opencal-1.2.0.img.xz"), None);
    }

    #[test]
    fn knows_an_image_file_name() {
        assert!(image_file_name_ok("opencal-1.1.0.img.xz"));
        assert!(!image_file_name_ok("opencal-.img.xz"));
        assert!(!image_file_name_ok("raspios.img.xz"));
        assert!(!image_file_name_ok("opencal-1.1.0.img"));
    }
}
