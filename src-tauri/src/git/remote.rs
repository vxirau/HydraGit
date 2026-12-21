//! Turns Git remote URLs into pages a browser can open.

/// `git@github.com:org/repo.git` -> `https://github.com/org/repo`.
pub fn web_url(remote: &str) -> Option<String> {
    let remote = remote.trim();
    let (authority, path) = if let Some((scheme, rest)) = remote.split_once("://") {
        if !matches!(scheme, "https" | "http" | "ssh" | "git") {
            return None;
        }
        rest.split_once('/')?
    } else {
        // scp-like syntax; a slash before the colon means a local path.
        remote.split_once(':').filter(|(host, _)| !host.contains('/') && host.len() > 1)?
    };

    // Drop credentials, and the port: ssh ports never serve the web page.
    let host = authority.rsplit('@').next()?;
    let host = host.split(':').next()?;
    let path = path.trim_matches('/');
    let path = path.strip_suffix(".git").unwrap_or(path);
    let valid_host = !host.is_empty()
        && host
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'-'));
    let valid_path = !path.is_empty()
        && !path
            .chars()
            .any(|character| character.is_whitespace() || character.is_control());
    (valid_host && valid_path).then(|| format!("https://{host}/{path}"))
}

pub fn commit_url(remote: &str, commit_hash: &str) -> Option<String> {
    let base = web_url(remote)?;
    let route = if base.contains("gitlab") {
        "-/commit"
    } else if base.contains("bitbucket") {
        "commits"
    } else {
        "commit"
    };
    Some(format!("{base}/{route}/{commit_hash}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn common_remote_forms_open_the_repository_page() {
        for remote in [
            "git@github.com:org/repo.git",
            "ssh://git@github.com:22/org/repo.git",
            "https://user:secret@github.com/org/repo.git",
            "https://github.com/org/repo/",
        ] {
            assert_eq!(web_url(remote).as_deref(), Some("https://github.com/org/repo"), "{remote}");
        }
    }

    #[test]
    fn local_and_unknown_remotes_have_no_page() {
        for remote in ["/srv/repo.git", "../repo", "C:\\repo", "file:///srv/repo", "ext::sh -c x", ""] {
            assert_eq!(web_url(remote), None, "{remote}");
        }
    }

    #[test]
    fn commit_pages_follow_each_host() {
        assert_eq!(
            commit_url("git@gitlab.com:a/b/c.git", "abc123").as_deref(),
            Some("https://gitlab.com/a/b/c/-/commit/abc123")
        );
        assert_eq!(
            commit_url("git@github.com:a/b.git", "abc123").as_deref(),
            Some("https://github.com/a/b/commit/abc123")
        );
    }
}
