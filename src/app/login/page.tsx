import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import LoginForm from "./LoginForm";

/** Halaman login layar penuh (tanpa sidebar). Bila sudah masuk, ke dashboard. */
export default async function LoginPage() {
  await connection();
  const user = await getSessionUser();
  if (user) redirect("/");
  return <LoginForm />;
}
