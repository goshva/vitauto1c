import { describe, expect, test } from 'bun:test';
import { canMove, neighbours } from '../../src/domain/step-move.ts';
import { stepsPanel } from '../../src/views/steps.ts';
import { processById } from '../../src/domain/process-map.ts';

// ПАНЕЛЬ ШАГОВ И ДОМЕН: КНОПКИ «НАЗАД» НЕТ И ОБРАТНОГО ШАГА НЕТ (DEC-OWNER-16).
//
// Проверяется именно отсутствие: и разметка панели, и состав соседей шага. Скрытая кнопка
// защитой не считается — серверный запрет `dir=prev` проверяется отдельно
// (`tests/integration/line-process.test.ts`).

const LAST_HAPPY = processById('happy')!.steps.length;

const at = (step: number) => [{ id: 'line-1', status: 'new', processId: 'happy', processStep: step }];

describe('панель шагов: движение только вперёд', () => {
  test('на первом шаге названо начало процесса, кнопки «Назад» нет', () => {
    const html = stepsPanel(at(1));
    expect(html).toContain('data-testid="step-start"');
    expect(html).toContain('начало процесса');
    expect(html).toContain('data-testid="step-next"');
    expect(html).not.toContain('step-prev');
    expect(html).not.toContain('Назад');
  });

  test('в середине процесса есть только «Вперёд»', () => {
    const html = stepsPanel(at(2));
    expect(html).toContain('data-testid="step-next"');
    expect(html).not.toContain('step-prev');
    expect(html).not.toContain('Назад');
    expect(html).not.toContain('step-start');
  });

  test('на последнем шаге назван конец процесса, кнопок движения нет', () => {
    const html = stepsPanel(at(LAST_HAPPY));
    expect(html).toContain('data-testid="step-end"');
    expect(html).toContain('процесс завершён');
    expect(html).not.toContain('step-prev');
    expect(html).not.toContain('Назад');
    expect(html).not.toContain('step-next');
  });
});

describe('домен шагов: обратного перехода нет', () => {
  test('у соседей шага есть только «вперёд»', () => {
    const nb = neighbours('happy', 2);
    expect(nb.forward?.n).toBe(3);
    expect(nb.total).toBe(LAST_HAPPY);
    expect(Object.keys(nb)).toEqual(['at', 'forward', 'total']);
  });

  test('canMove ведёт только на следующий шаг и молчит на последнем', () => {
    expect(canMove('happy', 1)?.n).toBe(2);
    expect(canMove('happy', LAST_HAPPY)).toBeNull();
    expect(canMove(null, null)).toBeNull();
    expect(canMove('нетакого', 1)).toBeNull();
  });
});
