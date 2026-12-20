import { getActiveToken } from "../../services/session";
import { canManageResponsibilities, canSeeSalaries } from "../../services/roles";
import { findPerson, getPersonSheet, listPeople } from "../../services/responsibilities";
import { getPaySheet } from "../../services/salaries";
import BaseLayout from "../../components/baseLayout";
import ResponsibilityEditor from "../../components/responsibilityEditor";
import SalaryPanel from "../../components/salaryPanel";
import { ButtonLink } from "../../components/ui/button";
import PageHeader from "../../components/ui/pageHeader";

// Zakres jednej osoby z edycją. Dostęp jak na schemacie.
export async function getServerSideProps(ctx) {
  const token = await getActiveToken(ctx.req);
  if (!token) return { redirect: { destination: "/users/signin", permanent: false } };
  if (!canManageResponsibilities(token)) return { notFound: true };

  const person = findPerson(ctx.params.id);
  if (!person) return { notFound: true };

  // Sąsiedzi po nazwisku — do przejścia przez cały zespół bez wracania na schemat.
  const people = listPeople();
  const active = people.filter((p) => p.isActive);
  const at = active.findIndex((p) => p.id === person.id);
  return {
    props: {
      person,
      people,
      initialSheet: getPersonSheet(person.id),
      initialPay: canSeeSalaries(token) ? getPaySheet(person.id) : null,
      previous: at > 0 ? active[at - 1] : null,
      next: at !== -1 && at < active.length - 1 ? active[at + 1] : null,
    },
  };
}

const full = (p) => `${p.name} ${p.surname}`;

export default function PersonPage({ person, people, initialSheet, initialPay, previous, next }) {
  const description = person.isActive ? `dział: ${person.section}` : `dział: ${person.section} · konto nieaktywne`;

  return (
    <BaseLayout>
      <PageHeader
        title={full(person)}
        description={description}
        actions={
          <ButtonLink href="/odpowiedzialnosci" variant="secondary">
            Cały zespół
          </ButtonLink>
        }
      />

      {/* key: przejście do sąsiada to ta sama trasa, więc bez niego formularze
          trzymałyby treść poprzedniej osoby — a tu także jej pensję. */}
      {initialPay && <SalaryPanel key={`pensja-${person.id}`} person={person} initialPay={initialPay} />}
      <ResponsibilityEditor key={person.id} person={person} people={people} initialSheet={initialSheet} />

      <nav aria-label="Kolejne osoby" className="mt-8 flex flex-wrap justify-between gap-2">
        {previous ? (
          <ButtonLink href={`/odpowiedzialnosci/${previous.id}`} variant="ghost">
            ← {full(previous)}
          </ButtonLink>
        ) : (
          <span />
        )}
        {next && (
          <ButtonLink href={`/odpowiedzialnosci/${next.id}`} variant="ghost">
            {full(next)} →
          </ButtonLink>
        )}
      </nav>
    </BaseLayout>
  );
}
