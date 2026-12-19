import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PARAGUAY_DEPARTMENTS } from '../src/data/paraguayRegions';
import {
  DEFAULT_APP_TAB,
  DEFAULT_DEPT_ID,
  parseAppNavUrlState,
  serializeAppNavUrlState,
} from '../src/lib/appNavigation';
import { PARAGUAY_MAX_BOUNDS } from '../src/components/radar/radarTools';
import {
  resolveOpenPopupUpdate,
  syncDepartmentMarkerRegistry,
  type MarkerLike,
  type MarkerRegistry,
} from '../src/components/radar/radarMarkerRegistry';

describe('P2: sincronización de ?tab=&dept= en URL e historial', () => {
  const validDeptIds = PARAGUAY_DEPARTMENTS.map((d) => d.id);

  it('parsea tab y dept válidos y cae a valores por defecto ante parámetros inválidos', () => {
    assert.deepEqual(parseAppNavUrlState('?tab=alertas&dept=itapua', validDeptIds), {
      tab: 'alertas',
      deptId: 'itapua',
    });
    assert.deepEqual(parseAppNavUrlState('?tab=invalida&dept=inexistente', validDeptIds), {
      tab: DEFAULT_APP_TAB,
      deptId: DEFAULT_DEPT_ID,
    });
    assert.deepEqual(parseAppNavUrlState('', validDeptIds), {
      tab: 'radar',
      deptId: 'asuncion',
    });
  });

  it('serializa tab y dept preservando parámetros existentes del radar (?lat=&lon=&z=&layer=&t=)', () => {
    const next = serializeAppNavUrlState(
      '?lat=-25.260&lon=-57.580&z=8&layer=infrared%2Brv&t=%2B3h',
      { tab: 'protocolos', deptId: 'alto_parana' }
    );
    const params = new URLSearchParams(next);
    assert.equal(params.get('tab'), 'protocolos');
    assert.equal(params.get('dept'), 'alto_parana');
    assert.equal(params.get('lat'), '-25.260');
    assert.equal(params.get('lon'), '-57.580');
    assert.equal(params.get('z'), '8');
    assert.equal(params.get('layer'), 'infrared+rv');
    assert.equal(params.get('t'), '+3h');
  });
});

describe('P2: límites geográficos del mapa (maxBounds)', () => {
  it('PARAGUAY_MAX_BOUNDS contiene los 19 departamentos de Paraguay con margen regional', () => {
    const [[south, west], [north, east]] = PARAGUAY_MAX_BOUNDS;
    assert.ok(south < north && west < east);
    for (const dept of PARAGUAY_DEPARTMENTS) {
      assert.ok(
        dept.lat > south + 1 && dept.lat < north - 1,
        `Latitud de ${dept.name} (${dept.lat}) debe quedar dentro de maxBounds con margen`
      );
      assert.ok(
        dept.lon > west + 1 && dept.lon < east - 1,
        `Longitud de ${dept.name} (${dept.lon}) debe quedar dentro de maxBounds con margen`
      );
    }
  });
});

describe('P2: actualización in-place de marcadores sin recrearlos al cambiar la hora', () => {
  it('reutiliza la misma instancia de marcador al actualizar datos y solo elimina IDs obsoletos', () => {
    const created: string[] = [];
    const removed: string[] = [];
    const updated: string[] = [];

    const makeFakeMarker = (id: string, initialHtml: string): MarkerLike => ({
      currentHtml: initialHtml,
      setIconHtml(html: string) {
        this.currentHtml = html;
        updated.push(`${id}:${html}`);
      },
      remove() {
        removed.push(id);
      },
    });

    const registry: MarkerRegistry<MarkerLike> = new Map();

    // Primer render: crea asuncion e itapua
    syncDepartmentMarkerRegistry({
      registry,
      nextItems: [
        { id: 'asuncion', html: '<span>28°</span>' },
        { id: 'itapua', html: '<span>25°</span>' },
      ],
      createMarker: (item) => {
        created.push(item.id);
        return makeFakeMarker(item.id, item.html);
      },
    });

    const asuncionRef = registry.get('asuncion');
    assert.ok(asuncionRef);
    assert.deepEqual(created, ['asuncion', 'itapua']);

    // Segundo render (+1h en deslizador): actualiza asuncion en el lugar, mantiene referencia y elimina itapua
    syncDepartmentMarkerRegistry({
      registry,
      nextItems: [
        { id: 'asuncion', html: '<span>31°</span>' },
      ],
      createMarker: (item) => {
        created.push(item.id);
        return makeFakeMarker(item.id, item.html);
      },
    });

    assert.equal(registry.get('asuncion'), asuncionRef, 'Debe reutilizar exactamente la misma instancia');
    assert.equal(asuncionRef.currentHtml, '<span>31°</span>');
    assert.deepEqual(created, ['asuncion', 'itapua'], 'No debe recrear el marcador existente');
    assert.deepEqual(removed, ['itapua'], 'Solo debe eliminar los marcadores que ya no están');
    assert.deepEqual(updated, ['asuncion:<span>31°</span>']);
  });

  it('resolveOpenPopupUpdate devuelve el departamento actualizado para refrescar popup sin cerrarlo', () => {
    const depts = [
      { department: { id: 'asuncion' }, temp: 31 },
      { department: { id: 'itapua' }, temp: 24 },
    ];
    assert.deepEqual(resolveOpenPopupUpdate(true, 'asuncion', depts, null), depts[0]);
    assert.equal(resolveOpenPopupUpdate(false, 'asuncion', depts, null), null);
    assert.equal(resolveOpenPopupUpdate(true, 'desconocido', depts, null), null);
    const custom = { department: { id: 'point_1' }, temp: 29 };
    assert.deepEqual(resolveOpenPopupUpdate(true, 'point_1', depts, custom), custom);
  });
});
