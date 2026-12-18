"use client";

export default function GlobalError() {
  return (
    <html lang="en">
      <body>
        <title>SprintPilot AI | Error</title>
        <main>
          <h1>SprintPilot AI could not start</h1>
          <button onClick={() => window.location.reload()}>Reload page</button>
        </main>
      </body>
    </html>
  );
}
