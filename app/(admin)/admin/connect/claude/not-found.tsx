import { AdminButton } from "@/components/admin/ui";

/** Общата 404 носи собствен <html>, а тук layout-ът вече го е сложил. */
export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-5 p-6 text-center">
      <p className="font-display text-7xl font-semibold text-coral-500">404</p>
      <h1 className="font-display text-2xl font-semibold text-ink">Страницата не е намерена</h1>
      <AdminButton href="/bg">Начало</AdminButton>
    </main>
  );
}
