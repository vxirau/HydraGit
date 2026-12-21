export const isMac = /Mac/.test(navigator.userAgent);

export const revealLabel = isMac ? "Show in Finder" : "Show in file manager";
