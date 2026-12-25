// Borra la base de datos LOCAL de desarrollo (apps/web/.data/pg). No afecta a ningún servidor remoto.
import { rmSync, existsSync } from "node:fs";
import path from "node:path";

const dir = path.resolve(process.env.DAYFLOW_DB_DIR || "./.data/pg");
if (!dir.includes(`${path.sep}.data${path.sep}`) && !process.env.DAYFLOW_DB_DIR) {
  console.error("Ruta inesperada, no se borra:", dir);
  process.exit(1);
}
if (existsSync(dir)) {
  rmSync(dir, { recursive: true, force: true });
  console.log("Base de datos local borrada:", dir);
} else {
  console.log("No había base de datos local en", dir);
}
