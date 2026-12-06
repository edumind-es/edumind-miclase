/**
 * Dos documentos de centro INVENTADOS para probar el lector de modelos: un
 * acta de tutoría en `.docx` y un acta de sesión de evaluación en `.odt`,
 * con la misma forma que los modelos corporativos de Galicia (tabla de
 * campos, cajas con título, firmantes, cabecera como imagen, Xunta Sans).
 *
 * Devuelven los ficheros de dentro del ZIP como datos; quien prueba los
 * empaqueta con `zip()` de `frontend/src/ia/xlsxMinimo.ts`. Ningún documento
 * real de un centro entra en el repositorio.
 */

/** Un PNG de 1×1, en base64: la «cabecera» del centro inventado. */
export const PNG_1X1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
const p = (texto, { negrita = false, color = '' } = {}) =>
  `<w:p><w:r><w:rPr>${negrita ? '<w:b/>' : ''}${color ? `<w:color w:val="${color}"/>` : ''}</w:rPr><w:t xml:space="preserve">${texto}</w:t></w:r></w:p>`
const celda = (texto = '', negrita = false) => `<w:tc>${texto ? p(texto, { negrita }) : '<w:p/>'}</w:tc>`
const fila = (...celdas) => `<w:tr>${celdas.join('')}</w:tr>`
const tabla = (...filas) => `<w:tbl>${filas.join('')}</w:tbl>`

export function ficherosDocx() {
  const documento = `<?xml version="1.0" encoding="UTF-8"?><w:document ${W}><w:body>
${p('ACTA DE REXISTRO DE TITORÍA. CURSO 2026-2027', { negrita: true, color: '0B6FB3' })}
${p('.')}
${tabla(
  fila(celda('Familia convocada', true), celda()),
  fila(celda('Lugar de reunión', true), celda('                 Ordinaria   ☐              Urxente   ☐')),
  fila(celda('Nº de reunión', true), celda('        Data                 Hora inicio                 Hora remate')),
  fila(celda('Titor/a', true), celda()),
  fila(celda('Propósito', true), celda()),
  fila(celda('Asistentes/as', true), celda()),
)}
${p('Temas tratados:', { negrita: true, color: '005A87' })}
${tabla(fila(celda()))}
${p('Resumo da Reunión:', { negrita: true, color: '005A87' })}
${tabla(fila(celda()))}
${p(' Acordos:', { negrita: true, color: '005A87' })}
${tabla(fila(celda()), fila(celda('O/A titor/a', true), celda('O/A mestre/a especialista', true), celda()))}
<w:sectPr/></w:body></w:document>`
  return [
    { nombre: '[Content_Types].xml', texto: '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>' },
    { nombre: 'word/document.xml', texto: documento },
    { nombre: 'word/header1.xml', texto: `<?xml version="1.0"?><w:hdr ${W}><w:p><w:r><w:drawing><a:blip r:embed="rId1" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"/></w:drawing></w:r></w:p></w:hdr>` },
    { nombre: 'word/_rels/header1.xml.rels', texto: '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/></Relationships>' },
    { nombre: 'word/media/image1.png', base64: PNG_1X1 },
    { nombre: 'word/footer1.xml', texto: `<?xml version="1.0"?><w:ftr ${W}>${p('Acta de rexistro de titoría')}<w:p><w:r><w:tab/><w:t>Páx. 2/2</w:t></w:r></w:p></w:ftr>` },
    { nombre: 'word/fontTable.xml', texto: `<?xml version="1.0"?><w:fonts ${W}><w:font w:name="Arial"/><w:font w:name="Xunta Sans"/></w:fonts>` },
  ]
}

const O = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"'
const op = (texto, estilo = 'P1') => `<text:p text:style-name="${estilo}">${texto}</text:p>`
const ocelda = (texto = '', estilo = 'P1') => `<table:table-cell>${texto ? op(texto, estilo) : '<text:p/>'}</table:table-cell>`
const ofila = (...celdas) => `<table:table-row>${celdas.join('')}</table:table-row>`
const otabla = (...filas) => `<table:table table:name="T"><table:table-column/>${filas.join('')}</table:table>`

export function ficherosOdt() {
  const contenido = `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${O}>
<office:font-face-decls><style:font-face style:name="Xunta Sans" svg:font-family="'Xunta Sans'"/></office:font-face-decls>
<office:automatic-styles>
  <style:style style:name="P1" style:family="paragraph"><style:text-properties fo:color="#000000"/></style:style>
  <style:style style:name="PT" style:family="paragraph"><style:text-properties fo:font-weight="bold" fo:color="#006099"/></style:style>
  <style:style style:name="PB" style:family="paragraph"><style:text-properties fo:font-weight="bold"/></style:style>
</office:automatic-styles>
<office:body><office:text>
${op('ACTA DA SESIÓN DE AVALIACIÓN', 'PT')}
${op('Curso académico 2026 2027')}
${otabla(
  ofila(ocelda('Nivel: º', 'PB'), ocelda('Grupo:', 'PB'), ocelda('Data: <text:s text:c="2"/>/10/2026', 'PB')),
  ofila(ocelda('Hora de comezo:', 'PB'), ocelda('Hora de remate:', 'PB'), ocelda('Avaliación: Inicial', 'PB')),
)}
${otabla(ofila(ocelda('PROFESORADO ASISTENTE QUE INCIDE NO GRUPO-CLASE', 'PT')), ofila(ocelda('Indicar todo o profesorado que asiste á avaliación')), ofila(ocelda()))}
${otabla(ofila(ocelda('Motivo da reunión', 'PB'), ocelda('Sesión da avaliación')))}
${op('DESENVOLVEMENTO DA SESIÓN', 'PT')}
${otabla(ofila(ocelda('1 VALORACIÓN XERAL DO GRUPO', 'PT')), ofila(ocelda()))}
${op('ACTA DA SESIÓN DE AVALIACIÓN', 'PT')}
${op('Continuación do curso académico 2026 2027')}
${otabla(ofila(ocelda('2 VALORACIÓNS INDIVIDUALIZADAS DO ALUMNADO', 'PT')), ofila(ocelda('Códigos para as anotacións do profesorado: T. · I. · AL')))}
${otabla(ofila(ocelda()))}
${otabla(ofila(ocelda('3 ACORDOS', 'PT')), ofila(ocelda('Anotar as conclusións ás que chega o equipo docente')), ofila(ocelda()))}
${op('Vilaproba, <text:s/>de outubro de 2026')}
${op('O/A titor/a', 'PB')}
</office:text></office:body></office:document-content>`
  const estilos = `<?xml version="1.0" encoding="UTF-8"?><office:document-styles ${O}><office:master-styles><style:master-page style:name="Standard">
<style:header><text:p><draw:frame><draw:image xlink:href="Pictures/cabecera.png"/></draw:frame></text:p></style:header>
<style:footer><text:p>Acta de avaliación<text:tab/>Páx. 2 / 2</text:p></style:footer>
</style:master-page></office:master-styles></office:document-styles>`
  return [
    { nombre: 'mimetype', texto: 'application/vnd.oasis.opendocument.text' },
    { nombre: 'content.xml', texto: contenido },
    { nombre: 'styles.xml', texto: estilos },
    { nombre: 'Pictures/cabecera.png', base64: PNG_1X1 },
  ]
}
