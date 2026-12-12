# GROMACS Script Studio

Constructor local de protocolos y scripts Bash para GROMACS. Con Node.js 24, ejecutá:

```bash
npm ci
npm run dev
```

También podés ejecutar `npm run build` y abrir `dist/index.html` en el navegador. El HTML generado funciona sin servidor ni conexión.

## Inspeccionar estructuras e índices

En **Estructuras → Cargar PDB** podés abrir varios archivos locales y cambiar de PDB o de modelo. Seleccioná una cadena o un residuo para ver sus posiciones, seriales y átomos y resaltarlos en el visor. La vista muestra coordenadas a partir de registros PDB sin inferir enlaces ni moléculas. El conteo incluye los registros HETATM y AltLoc y considera los segmentos delimitados por TER.

**Cargar índice NDX** lista los grupos, sus rangos y los números repetidos. Cuando el PDB tiene el mismo orden de átomos que el archivo usado para crear el índice, activá el mapeo para resaltar el grupo. Se indican las posiciones que exceden el número de registros del modelo. La posición usada por la interfaz es ordinal y comienza en 1. Puede diferir del serial PDB y cambiar al ejecutar `pdb2gmx` o cualquier otra operación que agregue, descarte o reordene átomos.

El navegador lee los archivos localmente. Las estructuras y el índice quedan en la sesión y se cargan de nuevo al reabrir o recargar la aplicación.

## Cómo armar un protocolo

1. En **Proyecto → Configuración del script**, indicá el ejecutable (`gmx`, `gmx_mpi` o una ruta), el directorio de trabajo y, si lo necesitás, `GMXLIB`. Las rutas relativas se resuelven en ese directorio.
2. Usá las pestañas **Preparación**, **Simulación** y **Análisis** para agregar módulos al protocolo. El selector **Comando individual** permite preparar solo un TPR, agregar una corrida a partir de un TPR existente o insertar un paso puntual.
3. Para cada entrada, escribí la ruta de un archivo existente o elegí una salida de un paso anterior. Revisá los enlaces si cambiás de rama. Guardá el JSON para recuperar la configuración.
4. Revisá el Bash en el panel derecho y elegí el alcance en **Exportar**. Ejecutalo en tu estación de trabajo con Bash.

| Módulo                               | Comandos                                    | Archivos que podés enlazar                                                                    |
| ------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Parametrizar o importar               | `pdb2gmx` o registrar archivos existentes | Coordenadas y TOP. La importación comprueba que ambos archivos existan al ejecutar el script. |
| Caja y solvente                       | `editconf`, `solvate`                   | GRO con caja o solvatado y, al solvatar con copia, TOP actualizado.                            |
| Iones                                 | `grompp`, `genion`                      | TPR para iones y, tras insertarlos, GRO y TOP ionizados.                                       |
| Minimización, NVT, NPT y producción | `grompp`, `mdrun`                       | TPR, MDP procesado y archivos de corrida configurados.                                         |
| Continuación                         | `mdrun` o `convert-tpr` + `mdrun`     | TPR extendido y archivos de corrida configurados.                                              |
| Procesado y análisis                 | `trjconv`, `rms`, `rmsf`, `energy`  | Trayectoria procesada o archivos XVG.                                                          |

| Exportación                     | Contenido                                                                                                                             |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| **Protocolo completo**     | Ejecuta todos los pasos en el orden del proyecto.                                                                                     |
| **Módulo seleccionado**   | Ejecuta los comandos que pertenecen al módulo. Comprueba que las salidas enlazadas de otros módulos ya existan.                     |
| **Módulo y dependencias** | Añade los productores de los archivos enlazados y sus dependencias transitivas. Las rutas manuales se tratan como entradas externas. |

**Cargar ejemplo → Preparación y simulación** arma una cadena desde un PDB hasta producción. Usa nombres ilustrativos para el PDB y los MDP de iones, minimización, NVT, NPT y producción. Aportá esos archivos y revisá el campo de fuerza, las restricciones, la generación de velocidades y los parámetros de continuación para tu sistema.

## Topologías, checkpoints y archivos derivados

- Para importar un sistema parametrizado externamente, conservá el TOP junto a los ITP y demás archivos referenciados por `#include`. La interfaz no copia ni verifica esos archivos secundarios.
- Para solvatar o agregar iones con una copia, ubicá el TOP de salida al lado del original. El Bash prepara GRO y TOP temporales y publica las salidas si GROMACS devuelve éxito. Las dos rutas finales deben estar libres. Los comandos individuales también permiten actualizar el TOP de entrada con `-p` si dejás vacía la ruta de la copia. Los proyectos previos conservan esa modalidad al abrirlos.
- Al agregar NVT, NPT o producción, el módulo puede tomar el CPT de la etapa que produjo las coordenadas si esa etapa expone un CPT. Revisá el MDP. Estas plantillas preparan el estado con `grompp -t`. La reanudación de una misma corrida usa `mdrun -cpi`. Para anexar resultados de una corrida existente, conservá su prefijo, sus archivos y los nombres de salida configurados originalmente.
- Si configurás una trayectoria comprimida en `mdrun`, el MDP tiene que habilitar su escritura. Verificá la correspondencia y el orden de los átomos entre cada trayectoria y su TPR, especialmente después de exportar un subconjunto con `trjconv`.

## Desarrollo

```bash
npm test
npm run build
```

Los formularios y argumentos viven en `src/modules/`. Las plantillas y la selección del alcance están en `src/protocol.ts`. El compilador en `src/compiler.ts` resuelve enlaces, valida rutas y genera el Bash. Las pruebas cubren la composición de módulos, el alcance de exportación y las salidas generadas en Bash con un ejecutable simulado.

Documentación de GROMACS 2026.2 para [grompp](https://manual.gromacs.org/2026.2/onlinehelp/gmx-grompp.html), [solvate](https://manual.gromacs.org/2026.2/onlinehelp/gmx-solvate.html), [genion](https://manual.gromacs.org/2026.2/onlinehelp/gmx-genion.html), [continuación de simulaciones](https://manual.gromacs.org/2026.2/user-guide/managing-simulations.html), [convert-tpr](https://manual.gromacs.org/2026.2/onlinehelp/gmx-convert-tpr.html), [rms](https://manual.gromacs.org/2026.2/onlinehelp/gmx-rms.html), [rmsf](https://manual.gromacs.org/2026.2/onlinehelp/gmx-rmsf.html) y [energy](https://manual.gromacs.org/2026.2/onlinehelp/gmx-energy.html).
