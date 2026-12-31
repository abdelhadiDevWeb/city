import { NotFoundCard } from "./NotFoundCard";

export const metadata = { title: "Page introuvable · City Connect" };

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-1 items-center justify-center bg-background px-4">
      <NotFoundCard />
    </main>
  );
}
