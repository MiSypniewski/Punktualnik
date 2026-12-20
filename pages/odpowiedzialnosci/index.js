import { useState } from "react";
import { getActiveToken } from "../../services/session";
import { canManageResponsibilities } from "../../services/roles";
import { getChart } from "../../services/orgChart";
import { listPeople } from "../../services/responsibilities";
import BaseLayout from "../../components/baseLayout";
import OrgChart from "../../components/orgChart";
import Button from "../../components/ui/button";
import PageHeader from "../../components/ui/pageHeader";
import Alert from "../../components/ui/alert";
import { Checkbox } from "../../components/ui/field";
import { sendChange } from "../../utils/responsibilities";

// Schemat zespołu: kto za co odpowiada. Wyłącznie konta z RESPONSIBILITY_EMAILS;
// dla reszty ta strona nie istnieje (404), tak jak podsumowania.
export async function getServerSideProps(ctx) {
  const token = await getActiveToken(ctx.req);
  if (!token) return { redirect: { destination: "/users/signin", permanent: false } };
  if (!canManageResponsibilities(token)) return { notFound: true };
  return { props: { initialChart: getChart(), people: listPeople() } };
}

export default function ResponsibilitiesPage({ initialChart, people }) {
  const [chart, setChart] = useState(initialChart);
  const [editing, setEditing] = useState(false);
  const [showTopics, setShowTopics] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  // Każda odpowiedź API to cały schemat, więc ekran nie składa stanu sam.
  const change = async (...args) => {
    setBusy(true);
    setErr("");
    try {
      setChart(await sendChange(...args));
      return true;
    } catch (e) {
      setErr(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <BaseLayout width="wide">
      <PageHeader
        title="Odpowiedzialności"
        description={
          editing
            ? "Zmieniasz układ schematu. Opisy osób zostają bez zmian."
            : "Kliknij osobę, żeby zobaczyć i zmienić jej zakres oraz zastępstwa."
        }
        actions={
          <>
            <Checkbox label="Pokaż tematy" checked={showTopics} onChange={(e) => setShowTopics(e.target.checked)} />
            <Button variant={editing ? "primary" : "secondary"} onClick={() => setEditing(!editing)}>
              {editing ? "Zakończ zmiany" : "Zmień układ"}
            </Button>
          </>
        }
      />
      <Alert className="mb-4">{err}</Alert>
      <OrgChart chart={chart} people={people} editing={editing} showTopics={showTopics} busy={busy} change={change} />
    </BaseLayout>
  );
}
