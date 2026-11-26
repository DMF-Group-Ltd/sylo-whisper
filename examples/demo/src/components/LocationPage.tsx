import type { LocationPageData } from '@/content/types';

// JSON for a <script> tag: "<" escaped so text can never close the tag.
const jsonLd = (o: unknown) => JSON.stringify(o).replace(/</g, '\\u003c');

// Plain, but real: h1, intro, sections, FAQs, JSON-LD. Every string is drawn as text.
export default function LocationPage({ d }: { d: LocationPageData }) {
  return (
    <main style={{ maxWidth: 760, margin: '0 auto', padding: '24px 16px', fontFamily: 'Georgia, serif', lineHeight: 1.6 }}>
      {d.structuredData?.map((item, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(item) }} />
      ))}
      <h1>{d.h1}</h1>
      {d.intro ? <p>{d.intro}</p> : null}
      {d.sections.map((s) => (
        <section key={s.heading}>
          <h2>{s.heading}</h2>
          {s.paragraphs.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </section>
      ))}
      {d.faqs.length > 0 && (
        <section>
          <h2>Questions people ask</h2>
          {d.faqs.map((f) => (
            <details key={f.q}>
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </section>
      )}
    </main>
  );
}
