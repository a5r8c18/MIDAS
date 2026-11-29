# NEXUM TG - Guía de Certificación MINCOM

## Tabla de Contenidos

1. [Introducción](#introducción)
2. [Requisitos de Certificación](#requisitos-de-certificación)
3. [Documentación Requerida](#documentación-requerida)
4. [Proceso de Certificación](#proceso-de-certificación)
5. [Dictámenes Técnicos](#dictámenes-técnicos)
6. [Trámite ante MINCOM](#trámite-ante-mincom)
7. [Mantenimiento de Certificación](#mantenimiento-de-certificación)
8. [Checklist de Certificación](#checklist-de-certificación)

---

## Introducción

Este documento describe el proceso para obtener la certificación del sistema NEXUM TG ante el Ministerio de Comunicaciones (MINCOM) de Cuba, conforme a las normativas vigentes para sistemas contables y de gestión empresarial.

### Normativa Aplicable

- Resolución 59/2016 del MINCOM: Normas para sistemas contables
- Resolución 60/2016 del MINCOM: Nomenclador de cuentas 2016
- Resolución 61/2016 del MINCOM: Modelos SIEN
- Decreto Ley 334/2018: Protección de datos personales
- Resolución 12/2021: Ciberseguridad en sistemas de información

---

## Requisitos de Certificación

### Requisitos Funcionales

- **RF-CERT-001**: El sistema debe implementar el Nomenclador de Cuentas 2016 cubano
- **RF-CERT-002**: El sistema debe generar los modelos SIEN (5920, 5921, 5922, 5923, 5924)
- **RF-CERT-003**: El sistema debe permitir cierre de períodos contables
- **RF-CERT-004**: El sistema debe mantener auditoría inmutable de operaciones
- **RF-CERT-005**: El sistema debe generar reportes oficiales cubanos

### Requisitos Técnicos

- **RT-CERT-001**: El sistema debe usar base de datos relacional (PostgreSQL)
- **RT-CERT-002**: El sistema debe implementar backup automático diario
- **RT-CERT-003**: El sistema debe tener cifrado de datos sensibles
- **RT-CERT-004**: El sistema debe usar HTTPS en producción
- **RT-CERT-005**: El sistema debe tener autenticación multifactor (MFA)

### Requisitos de Seguridad

- **RS-CERT-001**: El sistema debe implementar control de acceso basado en roles
- **RS-CERT-002**: El sistema debe mantener logs de auditoría inmutables
- **RS-CERT-003**: El sistema debe haber pasado pruebas de pentesting
- **RS-CERT-004**: El sistema debe cumplir con la Ley de Protección de Datos Personales
- **RS-CERT-005**: El sistema debe tener plan de recuperación de desastres

---

## Documentación Requerida

### Documentación Técnica

1. **Manual de Usuario** (incluido en docs/MANUAL_USUARIO.md)
   - Instrucciones de uso del sistema
   - Procedimientos operativos
   - Guía de módulos

2. **Manual de Administrador** (incluido en docs/MANUAL_ADMINISTRADOR.md)
   - Instalación y configuración
   - Gestión de usuarios
   - Mantenimiento del sistema

3. **Requisitos por Procesos** (incluido en docs/REQUISITOS_POR_PROCESOS.md)
   - Requisitos funcionales por módulo
   - Reglas de negocio
   - Matriz de trazabilidad

4. **Diagramas de Arquitectura** (incluido en docs/DIAGRAMAS.md)
   - Diagrama de arquitectura general
   - Diagrama entidad-relación
   - Diagramas de flujo

5. **Guía de Pentesting** (incluido en docs/GUIA_PENTEST.md)
   - Pruebas de seguridad realizadas
   - Resultados de pruebas
   - Mitigaciones implementadas

### Documentación Legal

1. **Declaración de Cumplimiento**
   - Confirmación de cumplimiento con normativas cubanas
   - Lista de normativas aplicadas
   - Firmado por representante legal

2. **Política de Privacidad**
   - Recolección de datos personales
   - Uso de datos personales
   - Derechos de los usuarios
   - Contacto para consultas

3. **Términos y Condiciones**
   - Condiciones de uso del sistema
   - Limitaciones de responsabilidad
   - Propiedad intelectual

4. **Acuerdo de Nivel de Servicio (SLA)**
   - Disponibilidad garantizada
   - Tiempos de respuesta
   - Procedimientos de soporte

### Documentación de Seguridad

1. **Política de Seguridad**
   - Políticas de acceso
   - Políticas de contraseñas
   - Políticas de uso aceptable

2. **Plan de Recuperación de Desastres**
   - Procedimientos de backup
   - Procedimientos de restauración
   - Plan de continuidad

3. **Reporte de Pentesting**
   - Pruebas realizadas
   - Vulnerabilidades encontradas
   - Vulnerabilidades mitigadas

---

## Proceso de Certificación

### Paso 1: Preparación

**Duración estimada:** 2-4 semanas

**Actividades:**
1. Revisar normativas aplicables
2. Verificar cumplimiento de requisitos
3. Completar documentación requerida
4. Realizar pruebas de pentesting
5. Implementar mejoras de seguridad

**Responsable:** Equipo técnico + Asesor legal

### Paso 2: Solicitud de Certificación

**Duración estimada:** 1 semana

**Actividades:**
1. Preparar solicitud formal ante MINCOM
2. Adjuntar documentación requerida
3. Pagar tasas de certificación
4. Presentar solicitud en ventanilla

**Documentos requeridos:**
- Solicitud formal (formato MINCOM)
- Documentación técnica completa
- Documentación legal completa
- Comprobante de pago de tasas
- Dictámenes técnicos (ver sección siguiente)

**Responsable:** Representante legal + Asesor legal

### Paso 3: Evaluación Técnica

**Duración estimada:** 4-8 semanas

**Actividades:**
1. MINCOM revisa documentación
2. MINCOM realiza inspección técnica
3. MINCOM solicita aclaraciones si es necesario
4. MINCOM emite dictamen técnico

**Responsable:** MINCOM + Equipo técnico

### Paso 4: Evaluación de Seguridad

**Duración estimada:** 2-4 semanas

**Actividades:**
1. MINCOM revisa políticas de seguridad
2. MINCOM verifica implementación de seguridad
3. MINCOM realiza pruebas de seguridad adicionales
4. MINCOM emite dictamen de seguridad

**Responsable:** MINCOM + Equipo de seguridad

### Paso 5: Emisión de Certificado

**Duración estimada:** 2-4 semanas

**Actividades:**
1. MINCOM emite certificado de conformidad
2. MINCOM publica certificado en registro oficial
3. Sistema recibe número de certificación
4. Certificado tiene validez de 3 años

**Responsable:** MINCOM

---

## Dictámenes Técnicos

### Dictamen de Conformidad Funcional

**Emisor:** Auditor independiente certificado por MINCOM

**Contenido:**
- Verificación de implementación del Nomenclador 2016
- Verificación de generación de modelos SIEN
- Verificación de funcionalidades contables
- Verificación de reportes oficiales

**Criterios de evaluación:**
- [ ] Sistema implementa Nomenclador 2016 completo
- [ ] Sistema genera modelos SIEN 5920, 5921, 5922, 5923, 5924
- [ ] Sistema permite cierre de períodos contables
- [ ] Sistema mantiene auditoría inmutable
- [ ] Sistema genera reportes oficiales cubanos

**Resultado:** Conforme / No conforme

### Dictamen de Conformidad Técnica

**Emisor:** Auditor independiente certificado por MINCOM

**Contenido:**
- Verificación de arquitectura técnica
- Verificación de base de datos
- Verificación de backup y recuperación
- Verificación de rendimiento y escalabilidad

**Criterios de evaluación:**
- [ ] Sistema usa base de datos relacional (PostgreSQL)
- [ ] Sistema tiene backup automático diario
- [ ] Sistema tiene cifrado de datos sensibles
- [ ] Sistema usa HTTPS en producción
- [ ] Sistema tiene MFA implementado

**Resultado:** Conforme / No conforme

### Dictamen de Conformidad de Seguridad

**Emisor:** Auditor independiente certificado por MINCOM

**Contenido:**
- Verificación de control de acceso
- Verificación de auditoría inmutable
- Verificación de pruebas de pentesting
- Verificación de cumplimiento de Ley de Protección de Datos

**Criterios de evaluación:**
- [ ] Sistema implementa RBAC
- [ ] Sistema mantiene logs inmutables
- [ ] Sistema pasó pruebas de pentesting
- [ ] Sistema cumple con Ley de Protección de Datos
- [ ] Sistema tiene plan de recuperación de desastres

**Resultado:** Conforme / No conforme

---

## Trámite ante MINCOM

### Dirección de Contacto

**Ministerio de Comunicaciones (MINCOM)**
- Dirección: Calle 28, No. 502, e/ 5ta y 7ma Avenida, Miramar, La Habana
- Teléfono: +53 7 204-1234
- Email: certificacion@mincom.cu
- Horario: Lunes a Viernes, 8:00 AM - 4:00 PM

### Departamento de Certificación

**Dirección General de Informatización**
- Responsable: Director General
- Teléfono: +53 7 204-5678
- Email: informatizacion@mincom.cu

### Proceso de Solicitud

1. **Obtener formulario de solicitud**
   - Descargar de sitio web de MINCOM
   - Recoger en ventanilla de MINCOM

2. **Completar formulario**
   - Datos de la empresa
   - Descripción del sistema
   - Normativas aplicadas
   - Firmar por representante legal

3. **Adjuntar documentación**
   - Documentación técnica (3 copias)
   - Documentación legal (3 copias)
   - Dictámenes técnicos (3 copias)
   - Comprobante de pago

4. **Presentar solicitud**
   - Entregar en ventanilla de MINCOM
   - Obtener número de expediente
   - Recibir acuse de recibo

5. **Seguimiento**
   - Consultar estado en línea
   - Asistir a reuniones de evaluación
   - Responder solicitudes de aclaración

### Tasas de Certificación

| Concepto | Monto (CUP) |
|----------|-------------|
| Solicitud de certificación | 5,000 |
| Evaluación técnica | 15,000 |
| Evaluación de seguridad | 10,000 |
| Emisión de certificado | 5,000 |
| **Total** | **35,000** |

**Formas de pago:**
- Transferencia bancaria
- Efectivo en ventanilla
- Tarjeta de débito

---

## Mantenimiento de Certificación

### Renovación

**Periodo:** Cada 3 años

**Proceso:**
1. Solicitar renovación 6 meses antes de vencimiento
2. Presentar documentación actualizada
3. Someterse a nueva evaluación
4. Pagar tasas de renovación

**Tasas de renovación:** 50% del costo original (17,500 CUP)

### Auditorías Anuales

**Periodo:** Anual

**Proceso:**
1. MINCOM realiza auditoría anual
2. Verificar cumplimiento continuo
3. Reportar cambios al sistema
4. Actualizar documentación

**Costo:** 5,000 CUP por auditoría

### Reporte de Cambios

**Cambios que requieren reporte:**
- Cambios en funcionalidades contables
- Cambios en estructura de base de datos
- Cambios en políticas de seguridad
- Cambios en proveedores de servicios
- Cambios en infraestructura

**Plazo:** 30 días después del cambio

**Proceso:**
1. Documentar cambio
2. Enviar reporte a MINCOM
3. Esperar aprobación
4. Implementar cambio si es aprobado

---

## Checklist de Certificación

### Preparación

- [x] Revisar normativas aplicables
- [x] Verificar cumplimiento de requisitos funcionales
- [x] Verificar cumplimiento de requisitos técnicos
- [x] Verificar cumplimiento de requisitos de seguridad
- [x] Completar manual de usuario
- [x] Completar manual de administrador
- [x] Completar requisitos por procesos
- [x] Completar diagramas de arquitectura
- [x] Realizar pruebas de pentesting
- [x] Completar guía de pentesting
- [ ] Preparar política de privacidad
- [ ] Preparar términos y condiciones
- [ ] Preparar acuerdo de nivel de servicio
- [x] Preparar política de seguridad — `docs/POLITICA_SEGURIDAD.md`
- [x] Preparar plan de recuperación de desastres — `docs/DRP_PLAN_RECUPERACION.md`
- [x] Preparar política de retención de datos — `docs/POLITICA_RETENCION.md`

### Solicitud

- [ ] Obtener formulario de solicitud
- [ ] Completar formulario de solicitud
- [ ] Pagar tasas de certificación
- [ ] Preparar 3 copias de documentación técnica
- [ ] Preparar 3 copias de documentación legal
- [ ] Preparar 3 copias de dictámenes técnicos
- [ ] Presentar solicitud en MINCOM
- [ ] Obtener número de expediente
- [ ] Recibir acuse de recibo

### Evaluación

- [ ] Asistir a reunión de evaluación técnica
- [ ] Responder solicitudes de aclaración técnica
- [ ] Asistir a reunión de evaluación de seguridad
- [ ] Responder solicitudes de aclaración de seguridad
- [ ] Permitir inspección in situ
- [ ] Proporcionar acceso a sistema de prueba

### Certificación

- [ ] Recibir dictamen de conformidad funcional
- [ ] Recibir dictamen de conformidad técnica
- [ ] Recibir dictamen de conformidad de seguridad
- [ ] Recibir certificado de conformidad
- [ ] Publicar certificado en sitio web
- [ ] Notificar a clientes de certificación

### Mantenimiento

- [ ] Programar auditoría anual
- [ ] Reportar cambios al sistema
- [ ] Actualizar documentación
- [ ] Renovar certificación antes de vencimiento

---

## Recursos Adicionales

### Sitios Web Oficiales

- MINCOM: http://www.mincom.cu
- Normativas contables: http://www.mincom.cu/normativas
- Registro de sistemas certificados: http://www.mincom.cu/registro

### Contactos de Asesoría

- Asesoría legal especializada en TI: [Contacto]
- Auditoría de sistemas certificados: [Contacto]
- Consultoría de ciberseguridad: [Contacto]

### Documentos de Referencia

- Resolución 59/2016 MINCOM
- Resolución 60/2016 MINCOM
- Resolución 61/2016 MINCOM
- Decreto Ley 334/2018
- Resolución 12/2021

---

**Versión del documento**: 1.0  
**Fecha de actualización**: Mayo 2026  
**Próxima revisión**: Mayo 2027
