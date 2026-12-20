import { getActiveToken } from "../../services/session";
import getUserData from "../../services/getUserData";
import BaseLayout from "../../components/baseLayout";
import Spinner from "../../components/spinner";
import Button from "../../components/ui/button";
import { Field, Input } from "../../components/ui/field";
import Alert from "../../components/ui/alert";
import PageHeader from "../../components/ui/pageHeader";
import ResponsibilityList from "../../components/responsibilityList";
import { canTrackTasks } from "../../services/roles";
import { ownResponsibilities } from "../../services/responsibilities";
import { signIn, useSession } from "next-auth/react";
import { useRouter } from "next/router";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import dayjs from "dayjs";
import "dayjs/locale/pl";
dayjs.locale("pl");

// Kontrola po stronie serwera. Wcześniej `getUserData` szło do bazy PRZED
// jakimkolwiek sprawdzeniem sesji, więc dane konta (imię, nazwisko, e-mail,
// dział, rola) trafiały do propsów każdemu, kto wpisał adres — także osobie
// niezalogowanej. Sprawdzenie w `useEffect` przekierowywało dopiero
// w przeglądarce, czyli PO wysłaniu danych.
export const getServerSideProps = async (context) => {
  const token = await getActiveToken(context.req);
  if (!token) {
    return { redirect: { destination: "/users/signin", permanent: false } };
  }

  // Cudzy profil to 404, a nie 403: odpowiedź „brak uprawnień” potwierdzałaby,
  // że konto o tym identyfikatorze istnieje.
  if (String(token.userID) !== String(context.params.id)) {
    return { notFound: true };
  }

  const userData = await getUserData(context.params.id);
  if (userData.length === 0) {
    return { notFound: true };
  }

  return {
    props: {
      userData,
      id: context.params.id,
      // Tylko własny opis i tylko udostępniony — szkic nie wychodzi z serwera.
      responsibilities: ownResponsibilities(token.userID),
    },
  };
};

// Kody błędów z API po ludzku; nieznany kod pokazujemy jak leci.
const ERROR_MESSAGES = {
  wrong_old_password: "Stare hasło się nie zgadza.",
  // Kody z Joi w services/updateUserPassowrd.js — dotyczą wyłącznie NOWEGO hasła.
  password_too_short: "Nowe hasło musi mieć co najmniej 10 znaków.",
  password_too_long: "Nowe hasło jest za długie (maksymalnie 200 znaków).",
  user_not_found: "Nie znaleziono konta. Zaloguj się ponownie.",
};

export default function UserData({ userData, id, responsibilities }) {
  const { data: session, status } = useSession();
  const user = { ...userData[0] };
  const router = useRouter();
  const userForm = useRef();
  // const loginForm = useRef();
  const [error, setError] = useState();
  const [formProcessing, setFormProcessing] = useState(false);

  // Cudzy profil odcina już getServerSideProps. Tutaj zostaje wyłącznie
  // przypadek sesji, która wygasła, kiedy strona była otwarta.
  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/users/signin");
    }
  }, [session, status]);

  const handleSubmit = async (e) => {
    // console.log(`session:`, session.user.id);
    e.preventDefault();
    if (formProcessing) return;
    setError(null);
    setFormProcessing(true);
    const form = new FormData(userForm.current);
    const payload = {
      userID: user.ID,
      oldPassword: form.get("oldPassword"),
      newPassword: form.get("newPassword"),
    };

    if (form.get("passwordConfirm").toLowerCase() === "potwierdzam") {
      setError("Śmieszek 😂😂😂");
      setFormProcessing(false);
      return;
    }

    if (payload.newPassword !== form.get("passwordConfirm")) {
      setError("Hasła się nie zgadzają!");
      setFormProcessing(false);
      return;
    }

    const response = await fetch("/api/users", {
      method: "PUT",
      body: JSON.stringify(payload),
      headers: {
        "Content-Type": "application/json",
      },
    });

    if (response.ok) {
      // Zmiana hasła unieważnia wszystkie sesje konta, także tę. Logujemy od razu
      // nowym hasłem, żeby osoba, która je zmieniła, nie wylądowała na ekranie
      // logowania. Inne urządzenia zostają wylogowane i o to chodzi.
      const relogin = await signIn("credentials", {
        email: user.email,
        password: payload.newPassword,
        redirect: false,
      });
      router.push(relogin?.ok ? "/users/password" : "/users/signin");
    } else {
      const body = await response.json();
      setFormProcessing(false);
      setError(ERROR_MESSAGES[body.error] || body.error);
    }
  };

  if (status !== "authenticated") {
    // console.log(`loading`);
    return <Spinner />;
  }

  return (
    <BaseLayout width="narrow">
      <PageHeader
        title={`${user.name} ${user.surname}`}
        description={`${user.email} · dział: ${user.section}`}
      />

      {canTrackTasks(user.role) && (
        <section className="mb-10">
          <h2 className="mb-4 text-sm font-bold uppercase tracking-signage">Za co odpowiadam</h2>
          <ResponsibilityList sheet={responsibilities} />
        </section>
      )}

      <h2 className="mb-4 text-sm font-bold uppercase tracking-signage">Zmiana hasła</h2>

      <form ref={userForm} onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Field label="Stare hasło" htmlFor="oldPassword">
          <Input
            type="password"
            id="oldPassword"
            name="oldPassword"
            autoComplete="current-password"
            required
          />
        </Field>
        {/* minLength tylko tutaj. Na polu "Stare hasło" byłoby błędem: konta sprzed
            wprowadzenia minimum mają hasła krótsze niż 10 znaków, a przeglądarka
            nie pozwoliłaby ich wpisać — czyli odebrałaby tym osobom jedyną drogę
            do ustawienia dłuższego. */}
        <Field label="Nowe hasło" htmlFor="newPassword" hint="Co najmniej 10 znaków.">
          <Input
            type="password"
            id="newPassword"
            name="newPassword"
            autoComplete="new-password"
            minLength={10}
            required
          />
        </Field>
        <Field label="Potwierdź nowe hasło" htmlFor="passwordConfirm">
          <Input
            type="password"
            id="passwordConfirm"
            name="passwordConfirm"
            autoComplete="new-password"
            required
          />
        </Field>

        {error && <Alert tone="danger">{error}</Alert>}

        {canTrackTasks(user.role) && (
          <Alert tone="warn">Zmiana hasła unieważni wszystkie Twoje klucze API. Integracje przestaną działać, dopóki nie wstawisz im nowych kluczy.</Alert>
        )}

        <Button type="submit" size="lg" disabled={formProcessing} className="self-start mt-1">
          {formProcessing ? "Zmieniam…" : "Zmień hasło"}
        </Button>
      </form>

      {canTrackTasks(user.role) && (
        <>
          <h2 className="mt-10 mb-2 text-sm font-bold uppercase tracking-signage">Klucze API</h2>
          <p className="text-sm text-muted">
            Sterowanie zadaniami ze skryptów i innych programów.{" "}
            <Link href="/users/klucze-api">
              <a className="text-accent-strong hover:underline">Zarządzaj kluczami</a>
            </Link>
          </p>
        </>
      )}
    </BaseLayout>
  );
}
