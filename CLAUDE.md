CLAUDE.md — Multi-Surface Search & AI Optimization Guidelines
This file provides instructions for Claude Code when creating, auditing, or refactoring web pages, content, APIs, and metadata. All generated or modified code and copy must optimize across traditional search engines, AI answer engines, and autonomous agents.

1. Core Optimization Targets
When working on this repository, optimize for the following surfaces simultaneously:

SEO (Search Engine Optimization): Crawlability, indexability, semantic HTML, internal linking, Core Web Vitals, and intent-aligned keywords.
GEO (Generative Engine Optimization): Citation-worthiness, verifiable statistics, clear entity definitions, and authoritative sourcing for AI synthesis (e.g., Google AI Overviews, Perplexity).
AEO (Answer Engine Optimization): Direct, concise answers formatted for Featured Snippets, People Also Ask (PAA), and voice assistants.
LLMO (Large Language Model Optimization): Unambiguous brand/product entity associations, consistent terminology, and clean plain-text/Markdown accessibility (llms.txt).
AAIO (Agentic AI Optimization): Machine-readable product/service data, predictable DOM structures, accessible forms/buttons, and well-documented APIs/endpoints for autonomous AI agents.
SXO (Search Experience Optimization): Fast time-to-value above the fold, clear visual hierarchy, intuitive UX, and friction-free conversion paths.
2. Structural & Content Rules (GEO, AEO, SXO)
Answer-First Formatting (BLUF):
Place a concise, 40–60 word direct answer immediately below primary <h1> and <h2> question-based headings before expanding into nuance.
Entity Clarity & Consistency:
Explicitly define core entities (brand name, product names, categories, key concepts) in plain declarative sentences (e.g., "[Brand] is a [category] that enables [audience] to [outcome].").
Avoid vague pronouns ("it", "this", "they") when referring to primary subjects in key summary paragraphs.
Citation & Fact Density:
Prefer concrete data points, benchmarks, dates, and attributed quotes over generic marketing fluff.
Use structured HTML (<table>, <ul>, <ol>, <dl>) for comparisons, steps, and specifications so parsers can extract facts cleanly.
Scannability & UX (SXO):
Keep paragraphs under 3–4 lines.
Ensure primary CTAs and interactive controls are visible without excessive scrolling and have clear, descriptive labels.
3. Technical & Markup Standards (SEO, AAIO, LLMO)
Semantic HTML5:
Enforce a strict heading hierarchy (<h1> once per page, followed sequentially by <h2> and <h3>).
Use <main>, <article>, <section>, <nav>, <aside>, <header>, and <footer> appropriately. Never use <div> or <span> for interactive buttons or links.
Structured Data (JSON-LD):
Include valid <script type="application/ld+json"> blocks on every content and product page.
Standard schemas to implement where applicable: Organization, WebSite, Article / TechArticle, FAQPage, HowTo, Product, Offer, and BreadcrumbList.
Connect entities using @id references and sameAs links to authoritative profiles.
Agentic Readiness (AAIO):
Ensure all interactive elements (buttons, inputs, selects) have explicit aria-label, name, id, and predictable data-testid attributes.
Do not hide critical pricing, availability, or specification data behind canvas elements or complex client-only interactions without SSR/SSG fallback HTML.
Maintain an up-to-date /llms.txt and /llms-full.txt in the public root summarizing site architecture, core offerings, and canonical documentation links.
Metadata & Crawl Directives:
Every page must define a unique <title> (50–60 chars), <meta name="description"> (140–160 chars), canonical <link rel="canonical">, and Open Graph / Twitter Card tags.
Verify robots.txt explicitly permits or manages crawlers (Googlebot, OAI-SearchBot, ClaudeBot, PerplexityBot) according to project policy, and keep sitemap.xml dynamically updated.
4. Audit & Review Checklist
Before finalizing changes to any page, template, or content file, verify:

[ ] SEO: Single <h1>, valid canonical tag, descriptive alt text on images, fast rendering (no layout-shifting un-sized media).
[ ] GEO: Contains verifiable facts/data, clear entity definitions, and structured lists/tables suitable for LLM extraction.
[ ] AEO: Key questions are answered directly within 40–60 words immediately following the heading.
[ ] LLMO: Brand/product relationships are unambiguous; /llms.txt reflects any major structural or product updates.
[ ] AAIO: Forms, actions, and structured pricing/specs are accessible in clean semantic HTML and JSON-LD without requiring complex UI workarounds.
[ ] SXO: Above-the-fold layout immediately satisfies user search intent with clear next steps.
5. Commands & Workflow
When asked to optimize a page, audit it against Section 4 first, list missing signals by category ([SEO], [GEO], [AEO], [LLMO], [AAIO], [SXO]), and then apply the code/content updates.
Preserve existing brand tone and styling; never sacrifice human readability for keyword stuffing.
