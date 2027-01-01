---
"@elabs-ai/components-ai": minor
"@elabs-ai/components-cli": minor
"@elabs-ai/components-marketing": minor
"@elabs-ai/components-ui": minor
---

A stored website page can have questions with answers, customer quotes and a table of plans. `@elabs-ai/components-marketing` has the components `Faq`, `Testimonial` and `PricingTable`, and the `site-safe` profile 1.1.0 the blocks of the same names. Their bindings are in `MARKETING_A2UI_BINDINGS`.

- `Faq` is native `<details>`: it opens without JavaScript. The answers are rich text on a stored page.
- `Testimonial` is a card, or with `size="lg"` one large quote on its own.
- `PricingTable` is a table in a wide place and one card for each plan in a narrow one. On a stored page its rows are inline or come from a table of the host with a `binding`.
- Rich text inside a list or an object of a block, also one of your own types, now reaches its component already drawn. A prop that is rich text itself stays a string.
- The blocks `marketing-faq-01`, `marketing-testimonials-01`, `marketing-testimonials-02` and `marketing-pricing-02` are built on them and now need `@elabs-ai/components-marketing`.
