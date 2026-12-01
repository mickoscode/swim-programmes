// True when the page is running as an installed app (opened from its icon). The app is for swimmers: the club's pages
// then leave out signing in, suggesting, writing reviews and links to the rest of the site. This is presentation only.
export const inApp = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
