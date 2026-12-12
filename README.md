# Tipovačka PWA

Multi-ligová fotbalová tipovačka postavená na **React 18 + Vite + TypeScript + Tailwind CSS** s bezserverovým backendem v **Google Apps Script + Google Sheets** (`backend/Code.gs`).

## Nasazení na GitHub Pages

1. Vytvoř nový GitHub repozitář (např. `tipovacka`) a nahraj do něj tento projekt na větev `main`.
2. Na GitHubu otevři **Settings → Pages → Build and deployment → Source** a vyber **GitHub Actions**.
3. Workflow `.github/workflows/deploy.yml` aplikaci automaticky otestuje, sestaví a publikuje na HTTPS adresu `https://<tvuj-ucet>.github.io/<nazev-repo>/`.
4. Pro první přihlášení administrátora otevři:
   `https://<tvuj-ucet>.github.io/<nazev-repo>/?invite=<tvuj-bootstrap-token>`

## Lokální spuštění

```bash
npm install
npm run dev
```

## Testy a build

```bash
npm test
npm run lint
npm run build
```
