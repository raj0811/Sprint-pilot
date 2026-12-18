"use client";

export default function ErrorPage() {
  return (
    <main className="space-y-4 p-6">
      <h1 className="text-2xl font-semibold">This page could not load</h1>
      <button className="rounded border px-4 py-2" onClick={() => window.location.reload()}>
        Reload page
      </button>
    </main>
  );
}
