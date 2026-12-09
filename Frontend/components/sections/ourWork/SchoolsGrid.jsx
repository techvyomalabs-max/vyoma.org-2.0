import { Card } from '@/components/common/Card';

export function SchoolsGrid({ schools }) {
  const active = schools.filter((s) => s.active !== false);
  return (
    <section className="bg-white px-6 py-12 sm:px-8">
      <div className="mx-auto grid max-w-[1240px] gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {active.map((s) => (
          <Card key={s.name} index={s.tag} title={s.name}>
            {s.body}
          </Card>
        ))}
      </div>
    </section>
  );
}
