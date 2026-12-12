# GROMACS Script Studio

Constructor local de scripts Bash para GROMACS. Levantá la interfaz con `npm run dev` o compilá el HTML autocontenido con `npm run build` y abrí `dist/index.html` en un navegador. Ese HTML funciona sin servidor ni conexión.

1. En **Configuración del script**, indicá el ejecutable (`gmx`, `gmx_mpi` o una ruta) y, si hace falta, el directorio de trabajo y `GMXLIB`. Escribí rutas absolutas o relativas al directorio de trabajo. Bash recibe las rutas literalmente, incluidas las que contienen espacios.
2. Agregá y ordená los pasos. Una entrada puede apuntar a la salida de un paso anterior o a una ruta que ya existe en tu equipo.
3. Revisá el Bash y descargá el `.sh`. Guardá el proyecto como JSON para recuperar los parámetros y los enlaces.
4. En tu estación de trabajo, cargá el entorno de GROMACS si corresponde. Desde el directorio del proyecto, ejecutá `bash /ruta/a/preparar.sh`. El script cambia al directorio de trabajo si se configuró uno.

| Módulo | Operación |
| --- | --- |
| `pdb2gmx` | Genera GRO, TOP e ITP de restricciones. Permite indicar un campo de fuerza instalado o local por nombre corto, modelo de agua, reconstrucción de hidrógenos y elección interactiva de terminales. |
| `editconf` | Convierte coordenadas a GRO y permite definir una caja periódica con una separación soluto–caja en nm. |
| `solvate` | Agrega solvente a una estructura con caja. Si se indica un TOP con `-p`, modifica ese archivo durante la ejecución. |
| `grompp` | Genera un TPR y registra el MDP procesado. Admite índice, coordenadas de referencia para restricciones y estado de continuación. |
| `genion` | Neutraliza o agrega sal en mol/L y actualiza la topología. Puede recibir el grupo de solvente configurado o pedirlo al ejecutar. |
| `mdrun` | Prepara el comando a partir de un TPR. Admite prefijo, continuación desde CPT, hilos OpenMP, interacciones no enlazadas en CPU/GPU y salida de trayectoria comprimida. |
| `trjconv` | Convierte formatos, recorta en ps y permite centrar y tratar la periodicidad. Acepta selecciones de grupo o las solicita en terminal. |

**Cargar ejemplo** incluye un flujo de solvatación con `protein.pdb`, `amber99sb-ildn`, `tip3p`, una caja dodecaédrica con 1 nm de separación y coordenadas `spc216.gro`. El segundo ejemplo añade `grompp` y `genion` para preparar un sistema neutralizado. Requiere que aportes un `ions.mdp` compatible con tu sistema. Sustituí los parámetros ilustrativos por los de tu proyecto.

La interfaz valida parámetros básicos y enlaces. El navegador trabaja con rutas de texto, así que la existencia de archivos, el reconocimiento de residuos, la compatibilidad del campo de fuerza y la composición de la topología quedan a cargo de GROMACS y de la revisión del sistema. Para convertir coordenadas sin generar topología, usá `editconf` con **Conservar caja de entrada**. Para ligandos, polímeros y residuos modificados, `pdb2gmx` requiere definiciones compatibles con el campo de fuerza.

## Desarrollo

Desde el directorio que contiene `package.json`, con Node.js 24:

```bash
npm ci
npm test
npm run dev
npm run build
```

El build genera `dist/index.html`, autocontenido. Cada módulo define sus campos, salidas, validación específica y argumentos en `src/modules/`. Para incorporar otro comando, registrá el módulo en `src/modules/index.ts`. El compilador resuelve enlaces y serializa argumentos para Bash. La interfaz React usa el mismo catálogo para construir los formularios. Un ejecutor local futuro puede usar los argumentos estructurados del catálogo con el ejecutable y directorio del proyecto.

Referencias de arquitectura [PharmaToxAI Studio](https://github.com/juanjosecas/pharmatoxai-studio), [Molecular Studio](https://github.com/sersegmd/gromacs-gui) y [YAMACS](https://github.com/YAMACS-SML/YAMACS).

Parámetros contrastados con GROMACS 2026.2 [pdb2gmx](https://manual.gromacs.org/2026.2/onlinehelp/gmx-pdb2gmx.html), [editconf](https://manual.gromacs.org/2026.2/onlinehelp/gmx-editconf.html) [solvate](https://manual.gromacs.org/2026.2/onlinehelp/gmx-solvate.html), [grompp](https://manual.gromacs.org/2026.2/onlinehelp/gmx-grompp.html), [genion](https://manual.gromacs.org/2026.2/onlinehelp/gmx-genion.html), [mdrun](https://manual.gromacs.org/2026.2/onlinehelp/gmx-mdrun.html) y [trjconv](https://manual.gromacs.org/2026.2/onlinehelp/gmx-trjconv.html).
