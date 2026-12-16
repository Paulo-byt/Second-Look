import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${siteUrl()}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${siteUrl()}/how-it-works`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${siteUrl()}/scams`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${siteUrl()}/faq`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${siteUrl()}/about`, changeFrequency: "yearly", priority: 0.4 },
    { url: `${siteUrl()}/privacy`, changeFrequency: "yearly", priority: 0.4 },
    { url: `${siteUrl()}/styleguide`, changeFrequency: "monthly", priority: 0.3 },
  ];
}
