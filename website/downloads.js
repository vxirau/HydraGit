const REPO = "vxirau/HydraGit";

function detectPlatform() {
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes("mac")) return { os: "mac", arch: /arm|apple/.test(ua) ? "arm64" : "x64" };
  if (ua.includes("win")) return { os: "win", arch: "x64" };
  if (ua.includes("linux")) return { os: "linux", arch: "x64" };
  return null;
}

function pickAsset(assets, os, arch) {
  const name = (asset) => asset.name.toLowerCase();
  if (os === "mac") {
    const suffix = arch === "arm64" ? "aarch64" : "x64";
    return assets.find((asset) => name(asset).endsWith(".dmg") && name(asset).includes(suffix))
      || assets.find((asset) => name(asset).endsWith(".dmg"));
  }
  if (os === "win") {
    return assets.find((asset) => name(asset).endsWith(".msi") && name(asset).includes("x64"))
      || assets.find((asset) => name(asset).endsWith(".msi"));
  }
  if (os === "linux") return assets.find((asset) => name(asset).endsWith(".appimage"));
  return null;
}

async function loadRelease() {
  const info = document.getElementById("releaseInfo");
  const grid = document.getElementById("downloadGrid");
  const fallback = document.getElementById("releaseFallback");

  try {
    const response = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=1`);
    if (!response.ok) throw new Error(String(response.status));

    const [release] = await response.json();
    if (!release) throw new Error("No public releases");

    let availableAssets = 0;
    for (const card of document.querySelectorAll(".dlCard")) {
      const asset = pickAsset(release.assets || [], card.dataset.os, card.dataset.arch);
      if (!asset) continue;
      card.href = asset.browser_download_url;
      card.hidden = false;
      availableAssets += 1;
    }

    if (!availableAssets) throw new Error("No supported installers");

    const detected = detectPlatform();
    if (detected) {
      const preferredCard = document.querySelector(`[data-os="${detected.os}"][data-arch="${detected.arch}"]`);
      if (preferredCard && !preferredCard.hidden) preferredCard.dataset.preferred = "true";
    }

    info.textContent = `Version ${release.tag_name.replace(/^v/, "")}`;
    grid.hidden = false;
    fallback.hidden = true;
    document.getElementById("releasesLink").href = release.html_url;
  } catch {
    info.textContent = "Installers are on their way. Until then, building it takes two commands.";
    grid.hidden = true;
    fallback.hidden = false;
  }
}

loadRelease();
