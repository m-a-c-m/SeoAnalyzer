# 🔍 SEO Analyzer — Free Online Tool

**Free SEO analyzer.** Audit the on-page SEO of any URL: title, meta description, headings, canonical, Open Graph tags and more, with a score out of 100. No sign-up, no ads, no API key.

🌐 **Live demo:** [miguelacm.es/tools/seo-analyzer](https://miguelacm.es/tools/seo-analyzer)

[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-blue?logo=typescript)](https://www.typescriptlang.org)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss)](https://tailwindcss.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-green)](LICENSE)

---

## ✨ Features

- **🔍 25 on-page checks:** Title and meta description length, H1 headings, canonical URL, viewport, language, charset, robots meta, favicon, image alt text, word count, JSON-LD, robots.txt and sitemap.xml.
- **🧾 Social tags:** Open Graph (title, description, image) and Twitter/X card.
- **🎯 Quick wins:** The three highest-impact problems to fix first.
- **🛡 Public addresses only:** Loopback, private and link-local addresses are refused, and every redirect is checked before it is followed.
- **⚡ Rate limited:** 10 analyses per minute per client IP.
- **📦 Embeddable:** Use it as an iframe on any website.
- **📄 Open source:** MIT license, use it freely.

---

## 🚀 Quick start

```bash
git clone https://github.com/m-a-c-m/SeoAnalyzer.git
cd SeoAnalyzer
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000), type a URL such as `https://example.com` and press **Analyze**. A URL without a scheme is treated as `https://`.

### Environment variables (optional)

```env
NEXT_PUBLIC_SITE_URL=https://miguelacm.es/tools/seo-analyzer
NEXT_PUBLIC_EMBED_URL=https://miguelacm.es/embed/seo-analyzer
```

### API

```
GET /api/seo?url=https://example.com
```

Returns JSON with `url`, `finalUrl`, `status` and `seo` (`score`, `grade`, `checks` and `quickWins`). Each check has `id`, `label`, `passed`, `value`, `tip`, `impact`, `points` and `maxPoints`. Responses are `400` for an invalid or non-public URL, `422` when the URL does not return HTML and `429` when the rate limit is reached.

---

## 📦 Embed on your website

### Iframe

```html
<iframe
  src="https://miguelacm.es/embed/seo-analyzer"
  width="100%"
  height="700"
  style="border:none;border-radius:12px;"
  title="SEO Analyzer — miguelacm.es"
  loading="lazy"
></iframe>
```

### Link with attribution

```html
<a href="https://miguelacm.es/tools/seo-analyzer" target="_blank" rel="noopener">
  SEO Analyzer — free tool by MACM
</a>
```

---

## 🛠 Tech Stack

| Technology | Version | Purpose |
|---|---|---|
| [Next.js](https://nextjs.org) | 16 | React framework + API route |
| [TypeScript](https://www.typescriptlang.org) | 5 | Type safety |
| [Tailwind CSS](https://tailwindcss.com) | 4 | Styling |
| [Zod](https://zod.dev) | 4 | Input validation |
| [react-icons](https://react-icons.github.io/react-icons/) | 5 | Icons |

---

## 📄 License

MIT © [Miguel Ángel Colorado Marin (MACM)](https://miguelacm.es)

Built by **[MACM](https://miguelacm.es)**, Full Stack Developer & Cybersecurity Specialist from Guadalajara, Spain.

- 🌐 Portfolio: [miguelacm.es](https://miguelacm.es)
- 💼 LinkedIn: [linkedin.com/in/macm](https://www.linkedin.com/in/macm/)
- 🐙 GitHub: [github.com/m-a-c-m](https://github.com/m-a-c-m)
