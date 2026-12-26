// Where people can support Watchwright's author. One list, so the About page and anything
// else that shows support buttons stay in step.
export interface SupportLink {
  id: "github" | "kofi" | "paypal";
  label: string;
  detail: string;
  href: string;
}

export const supportLinks: SupportLink[] = [
  {
    id: "github",
    label: "Sponsor on GitHub",
    detail: "Monthly or one-time, through GitHub Sponsors.",
    href: "https://github.com/sponsors/DumiFlex",
  },
  {
    id: "kofi",
    label: "Ko-fi",
    detail: "Leave a one-off tip.",
    href: "https://ko-fi.com/dumiflex",
  },
  {
    id: "paypal",
    label: "PayPal",
    detail: "Send any amount through PayPal.me.",
    href: "https://paypal.me/DumiFlex",
  },
];
