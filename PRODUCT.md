# PRODUCT

> Captured non-interactively from docs/requirements.md v1.0. Assumptions are labelled **(assumed)**.

## What it is
A personal, static web app: "本場イタリアン伝統レシピ＆食材逆引き". The user types or taps the ingredients they have and gets traditional
Italian dishes ranked by how many required ingredients they already own, how many are missing, and how traditional the dish is.

## Mode
**Operate** (a task tool used repeatedly, in a kitchen, on phone and desktop). Scanability and consistency lead; ambition shows as
craft and restraint, not spectacle.

## Users and use scene
- One owner (Japanese-speaking, cooks Italian food at home), later a few people on the same Tailscale network. **(assumed)**
- Used standing in a kitchen, often on a phone with one hand, warm evening light, sometimes with wet hands: large tap targets, high contrast.
- Also used on a desktop to plan a week.

## Voice
Japanese UI. Italian culinary terms appear alongside the Japanese (原語併記): the tone of a well-edited cookbook / bilingual dictionary,
calm and exact, not gamified.

## Content truths
- Dish: title_ja + title_it, region, authenticity (1–5), ingredients (required / optional), traditional steps with Italian terms, source URL.
- `notes_alt` (substitutes, variants) is shown in its **own labelled section**, never mixed into the traditional steps.
- Images come from `R2_BASE_URL + "/" + image_key`, with category fallback then recipe fallback. Sample data uses illustrated placeholders.

## Non-goals
Accounts, comments, real-time LLM calls, public exposure, ads, gamification.

## Anti-references
Generic SaaS dashboards, purple/blue AI gradients, glassmorphism, food-delivery app neon, stock-photo grids, emoji as icons.
