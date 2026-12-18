"use server";
import { redirect } from "next/navigation";
import { logIn, logOut } from "@/lib/auth";

export async function loginAction(formData: FormData) {
  const ok = await logIn(String(formData.get("password") ?? ""));
  redirect(ok ? "/pro" : "/connexion?erreur=1");
}

export async function logoutAction() {
  await logOut();
  redirect("/connexion");
}
