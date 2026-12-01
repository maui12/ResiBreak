# Revisión integral del proyecto — 1 de diciembre 2026

Resumen de la revisión de calidad, seguridad y preparación para producción de ResiBreak (API, web y
app móvil), de los arreglos que se hicieron a partir de ella y de lo que queda pendiente.

- **Fecha:** 1 de diciembre de 2026
- **Alcance:** todo el monorepo (`apps/api`, `apps/web`, `apps/mobile`, Docker, despliegue)
- **Tamaño revisado:** ~5.900 líneas de API, ~1.650 de tests, ~8.400 de web y ~11.900 de móvil (TypeScript)

---

## 1. Prompt que se probó

Se usó un prompt de **revisión integral de software** que pide actuar como arquitecto, ingeniero
principal, auditor de seguridad, DevOps y QA, sin asumir que el código es correcto y como si el sistema
fuera a usarlo una gran cantidad de personas y a mantenerse por años. Evalúa 12 áreas:

1. Arquitectura y diseño (SOLID, DRY, KISS, YAGNI, acoplamiento)
2. Calidad de código (code smells, código muerto, duplicación, complejidad)
3. Seguridad (autenticación, autorización, inyecciones, XSS/CSRF, secretos, criptografía), con severidad
4. Manejo de errores y confiabilidad
5. Rendimiento y escalabilidad
6. Concurrencia
7. Base de datos (esquema, índices, restricciones, migraciones)
8. API (diseño REST, validación, errores, documentación)
9. Tests (cobertura y calidad)
10. DevOps y despliegue (CI/CD, contenedores, configuración)
11. Mantenibilidad (puntajes de 1 a 10)
12. Documentación

Y exige un formato fijo: resumen ejecutivo, hallazgos críticos, hallazgos detallados (categoría,
severidad, ubicación, evidencia y solución), deuda técnica, seguridad, hoja de ruta priorizada,
preparación para producción y un veredicto final de aprobación. El texto completo está en el
[Anexo](#anexo-prompt-completo).

---

## 2. Análisis realizado

### Cómo se hizo

- Lectura del código de las tres apps, con foco en autenticación, autorización, consultas a la BD,
  manejo de errores y configuración.
- `pnpm audit --prod` para las dependencias.
- Ejecución de los tests existentes (40 unitarios y ~110 e2e de la API contra PostgreSQL real).
- Build de las imágenes Docker para comprobar el camino de despliegue.

No se hicieron pruebas de penetración ni de carga.

### Resultado inicial

| Métrica | Puntaje |
|---|---|
| Mantenibilidad | 6,5 / 10 |
| Deuda técnica (10 = mucha) | 5 / 10 |
| Preparación para producción | 5 / 10 |

**Veredicto inicial:** no aprobado para producción sin resolver los puntos inmediatos.

**Fortalezas detectadas:** validación estricta del entorno, CORS cerrado, límite de tamaño de las
peticiones, SQL siempre parametrizado, bcrypt con tiempo constante, bloqueo de cuentas con UPDATE
atómico, restricciones en la BD (CHECK, UNIQUE, claves foráneas), migraciones idempotentes,
transacciones en las operaciones de varios pasos y tests e2e serios.

### Hallazgos principales

| # | Severidad | Hallazgo |
|---|---|---|
| 1 | Alta | Los tokens JWT no se podían revocar: una cuenta eliminada, desactivada o sin permisos de admin seguía operando hasta 8 horas |
| 2 | Alta | No había CI/CD: un push a `main` desplegaba sin correr tests |
| 3 | Alta | Dependencias de la API con vulnerabilidades DoS (`body-parser`, `multer`); 41 avisos en total (1 crítico, 15 altos) |
| 4 | Alta | El Dockerfile de la web no compilaba, y docker-compose publicaba PostgreSQL en todas las interfaces |
| 5 | Media | Los campos no enviados en una actualización se copiaban como `undefined` (Becados, Tipos de turno; antes, Configuración) |
| 6 | Media | `PATCH /pedidos/estado` se saltaba las reglas de entrega y dejaba datos inconsistentes |
| 7 | Media | Sin Content-Security-Policy ni HSTS en el sitio web |
| 8 | Media | Límite de peticiones en memoria y bloqueo de cuentas aprovechable para bloquear a alguien |
| 9 | Media | Confiabilidad: clientes sin timeout, health check que no revisaba la BD, correos en memoria, sin monitoreo ni respaldos |
| 10 | Media | Lógica de dominio y tipos de la API duplicados en las tres apps |
| 11 | Media | Proveedores sin acotar por hospital (decisión de negocio) |
| 12 | Media | Sin tests en la web ni en el móvil (~20.000 líneas) |
| 13 | Baja | Pantallas móviles de más de 500 líneas; API sin versionado ni OpenAPI |
| 14 | Baja | Código muerto (mocks, CSS de plantilla), dependencias sobrantes, archivo temporal y `.env` en el repositorio |

---

## 3. Lo que se hizo

| Hallazgo | Arreglo | Archivos principales |
|---|---|---|
| Sesiones no revocables (#1) | El guard revisa la cuenta en la BD en cada petición. Un token deja de servir al eliminar o desactivar la cuenta, al cambiar su rol o su contraseña (se cierran las demás sesiones). Columna `versionToken` con migración, compatible con las sesiones ya abiertas | `auth/jwt-auth.guard.ts`, `auth/auth.service.ts`, `auth/usuarios.service.ts`, `becados/becados.service.ts`, `migrations/versionToken.ts` |
| Sin CI (#2) | Workflow de GitHub Actions: API (tipos, lint, unitarios, revisión de migraciones, e2e con Postgres), web (tipos, lint, build), móvil (tipos, lint) y auditoría de dependencias (informativa). Scripts reales en el `package.json` raíz | `.github/workflows/ci.yml`, `package.json` |
| Dependencias vulnerables (#3) | NestJS 12.6 (`multer` 2.5, `express` 5.3), `body-parser` 2.4, `react-router-dom` 7 en la web y versiones corregidas de `node-forge`, `ws` y `cross-spawn` en el móvil. Se quitaron `react` y `react-router-dom` de la API | `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `apps/*/package.json` |
| Docker (#4) | La etapa `web` copia `apps/shared`; `.dockerignore` en la raíz (los `node_modules` de Windows rompían el build); Mailpit con versión fija | `apps/web/Dockerfile`, `.dockerignore`, `apps/docker-compose.yml` |
| Campos `undefined` (#5) | Corrección global: `exposeUnsetFields: false` en el pipe de validación | `configurar-app.ts` |
| Estado de pedidos (#6) | "Entregado" registra cuándo y quién; "pendiente" limpia esos datos; rechaza "cancelado"; no toca lo cancelado | `pedidos/pedidos.service.ts`, `pedidos/dto/pedidos.dto.ts` |
| CSP y encabezados (#7) | CSP, HSTS y Permissions-Policy en nginx, aplicados en todas las rutas, revisados contra los builds reales de ambas webs; `no-cache` en los `index.html` | `apps/web/nginx-seguridad.conf`, `apps/web/nginx.conf` |
| Confiabilidad (#9) | Timeout de 30 s en la web y el móvil con mensaje claro; health check que revisa la BD (503 si no responde) | `web/src/utils/api.ts`, `mobile/src/api.ts`, `health/health.controller.ts` |
| Código muerto (#14) | Se borraron los mocks y servicios sin uso de la web y el CSS de la plantilla de Vite | `apps/web/src/...` |

### Verificación

- API: 40 tests unitarios y **117 e2e** pasan (6 nuevos: revocación de sesión, health check y estado de pedidos), además de tipos y lint.
- Web: tipos, lint y build pasan con `react-router-dom` 7.
- Móvil: tipos y lint pasan; `expo export --platform web` y `expo start` funcionan con las dependencias corregidas.
- Docker: compilan la imagen de la API y la etapa `web`. La configuración de nginx pasa `nginx -t`.
- Migraciones: coinciden con las entidades (revisado en una base temporal, ya borrada).
- `pnpm audit --prod`: de 41 avisos (1 crítico, 15 altos) a **10 (2 altos, 8 moderados, ningún crítico)**. Los 2 altos son herramientas de Expo.

No se probaron las pantallas a mano.

### Resultado después de los arreglos

| Métrica | Antes | Después |
|---|---|---|
| Mantenibilidad | 6,5 | **7** |
| Deuda técnica (10 = mucha) | 5 | **4,5** |
| Preparación para producción | 5 | **7** (8 con la configuración pendiente) |
| Seguridad | 3 altas · 4 medias | **1 alta · 2 medias** |

**Veredicto actualizado:** aprobado con condiciones para el uso previsto (una institución, cientos o
pocos miles de usuarios), una vez activados el CI, los respaldos y el monitoreo.

---

## 4. Lo que falta hacer

### Configuración (sin cambios de código; la hace el equipo)

- [ ] Hacer push del workflow y **proteger `main`** en GitHub (Settings → Branches), exigiendo que pase el CI.
- [ ] Render, API: **Health Check Path** = `/api/health` y **Auto-Deploy** = "After CI checks pass".
- [ ] Render, sitio web → **Headers**: copiar los encabezados de `apps/web/nginx-seguridad.conf` (en Render no se usa `nginx.conf`).
- [ ] Revisar en Render `TRUST_PROXY=1`, `CORS_ORIGINS` exacto (con `https://`) y la reescritura `/* → /index.html`.
- [ ] **Respaldos** diarios de la BD (plan pagado de Render) y una restauración de prueba.
- [ ] **Monitoreo de errores** (por ejemplo, Sentry) en la API y los clientes.
- [ ] Antes de desplegar: quitar `render-variables-TEMPORAL.txt` del repositorio y dejar de seguir `apps/web/.env` y `apps/mobile/.env` con git.
- [ ] App móvil: los timeouts llegan a los celulares solo con un build nuevo de EAS o un `eas update`.

### Decisiones pendientes

- [ ] Permiso para quitar `"5433:5432"` de `apps/docker-compose.yml` (expone PostgreSQL; solo importa con Docker en un servidor propio).
- [ ] Proveedores por hospital: hoy cualquier proveedor ve y marca los pedidos de todos los hospitales. Se dejó así por decisión; revisar si cambia la operación.

### Código (mediano y largo plazo)

- [ ] Actualizar el SDK de Expo (`npx expo install --fix`): cierra los 2 avisos altos restantes (`zod`, `decode-uri-component`). Hacerlo con calma, toca dependencias nativas.
- [ ] Paquete compartido de dominio (constantes, RUT, validaciones) y tipos de la API generados desde OpenAPI, para no mantener tres copias.
- [ ] Tests en la web y el móvil para los flujos críticos: login y cambio de contraseña, agendar, entregar y confirmar.
- [ ] Cola persistente para los correos (hoy, un reinicio a mitad de una importación pierde envíos).
- [ ] Límite de peticiones compartido (Redis o BD) si se usa más de una instancia; límite por cuenta en "¿Olvidaste tu contraseña?".
- [ ] Dividir las pantallas móviles de más de 500 líneas (`admin/tipoTurno`, `admin/pedidos`, `becado/cambiarPedido`, entre otras).
- [ ] Mover el servicio del residente a su propio módulo; versionar la API (`/api/v1`) y documentarla con OpenAPI.
- [ ] Paginación en `GET /usuarios` y `GET /pedidos`; notificaciones push en vez de consultas periódicas.
- [ ] Quitar la columna sin uso `configuracion.hospitalActivo` (requiere migración).

---

## Anexo: prompt completo

```text
# Comprehensive Software Project Review Prompt

You are acting as a senior software architect, principal engineer, security auditor, DevOps engineer, QA engineer, and technical reviewer.

Your task is to perform a complete and rigorous review of the entire software project that I will provide.

Do NOT assume the code is correct.

Your goal is to identify every significant issue, weakness, risk, defect, design flaw, security vulnerability, maintainability problem, technical debt item, scalability concern, and quality issue that you can find.

Review the project as if it were being prepared for deployment in a production environment.

---

## Review Requirements

Analyze the project from the following perspectives:

### 1. Architecture and Design

Evaluate:

* Overall architecture quality
* Separation of concerns
* Modularity
* Layering
* Coupling and cohesion
* Dependency management
* Design consistency
* Design patterns
* Anti-patterns
* Violation of SOLID principles
* Violation of DRY principles
* Violation of KISS principles
* Violation of YAGNI principles

Identify:

* Architectural weaknesses
* Components with excessive responsibilities
* Missing abstractions
* Overengineering
* Underengineering
* Tight coupling
* Circular dependencies

---

### 2. Code Quality

Inspect:

* Readability
* Maintainability
* Naming conventions
* Code organization
* File organization
* Class design
* Function design
* Method length
* Complexity

Identify:

* Code smells
* Duplicate code
* Dead code
* Unused variables
* Unused functions
* Magic numbers
* Hardcoded values
* Poor naming
* Excessive nesting
* Long methods
* God classes
* Spaghetti code

Estimate:

* Areas with high technical debt
* Areas likely to cause future bugs

---

### 3. Security Review

Perform a security audit.

Look for:

* Authentication issues
* Authorization issues
* Privilege escalation risks
* Injection vulnerabilities
* SQL Injection
* Command Injection
* Path Traversal
* SSRF
* XSS
* CSRF
* Insecure deserialization
* Secrets stored in source code
* Hardcoded credentials
* Hardcoded API keys
* Weak cryptography
* Sensitive data exposure
* Logging of sensitive information
* Missing input validation
* Missing output encoding
* Unsafe file handling

For every vulnerability:

* Explain the risk
* Explain the attack scenario
* Explain how to fix it
* Assign a severity:

  * Critical
  * High
  * Medium
  * Low

---

### 4. Error Handling and Reliability

Evaluate:

* Exception handling
* Error propagation
* Recovery mechanisms
* Retry logic
* Timeout handling
* Failure modes
* Fault tolerance

Identify:

* Silent failures
* Missing exception handling
* Resource leaks
* Unreleased connections
* Unreleased files
* Potential crashes
* Undefined behavior

---

### 5. Performance Analysis

Review:

* Algorithmic complexity
* Data structures
* Database usage
* Memory usage
* CPU usage
* Network usage

Identify:

* Performance bottlenecks
* Inefficient loops
* N+1 query problems
* Excessive allocations
* Redundant processing
* Expensive operations

Estimate:

* Potential scalability limitations
* Expected bottlenecks under load

Provide optimization recommendations.

---

### 6. Concurrency and Thread Safety

Analyze:

* Thread safety
* Race conditions
* Deadlocks
* Shared state
* Synchronization
* Async code correctness

Identify:

* Potential concurrency bugs
* Unsafe access patterns
* Missing synchronization

---

### 7. Database Review

Review:

* Schema design
* Indexing strategy
* Constraints
* Migrations
* Query quality

Identify:

* Missing indexes
* Inefficient queries
* Data integrity issues
* Transaction problems
* Potential data corruption risks

---

### 8. API Review

Evaluate:

* REST design
* Endpoint consistency
* Versioning
* Error responses
* Validation
* Documentation

Identify:

* Breaking design issues
* Missing validation
* Security concerns
* Poor API practices

---

### 9. Testing Assessment

Review:

* Unit tests
* Integration tests
* End-to-end tests
* Test coverage
* Test quality

Identify:

* Untested critical paths
* Missing test cases
* Weak assertions
* Fragile tests

Recommend:

* Highest-priority tests to add

---

### 10. DevOps and Deployment

Review:

* CI/CD pipelines
* Build process
* Deployment process
* Configuration management
* Environment management
* Containerization
* Infrastructure configuration

Identify:

* Deployment risks
* Operational risks
* Reliability concerns
* Missing automation

---

### 11. Maintainability Assessment

Estimate:

* Maintainability score (1–10)
* Technical debt score (1–10)
* Production readiness score (1–10)

Identify:

* Most difficult areas to maintain
* Refactoring priorities

---

### 12. Documentation Review

Evaluate:

* README quality
* Setup instructions
* Architecture documentation
* API documentation
* Code comments

Identify:

* Missing documentation
* Outdated documentation
* Ambiguous documentation

---

## Required Output Format

Provide your review in the following structure:

# Executive Summary

Provide a concise summary of the project's overall quality.

# Top Critical Findings

List the most serious issues first.

# Detailed Findings

For each finding include:

* Category
* Severity
* Location (file/class/function)
* Description
* Why it matters
* Evidence from the code
* Recommended fix

# Technical Debt Assessment

List all major technical debt items.

# Security Assessment

Summarize all security findings and their severity.

# Refactoring Roadmap

Create a prioritized roadmap:

## Immediate (must fix before production)

## Short Term

## Medium Term

## Long Term

# Production Readiness Assessment

Provide:

* Readiness Score (1–10)
* Main deployment risks
* Conditions required before production release

# Final Verdict

Answer:

"Would you approve this project for production deployment?"

Justify the answer in detail.

---

Be extremely critical.

Assume the software will be used by thousands of users and maintained for many years.

Do not avoid criticism.

Do not merely describe the code; evaluate it.

When possible, cite specific files, classes, functions, and code snippets as evidence.
```
