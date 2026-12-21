'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
} from 'react';

type SelectorColorFotoProps = {
  imagenUrl: string;
  colorActual: string;
  onElegirColor: (hex: string) => void;
};

type EstadoCarga = {
  url: string;
  listo: boolean;
  error: string | null;
};

type MuestraLupa = {
  url: string;
  xPct: number;
  yPct: number;
  px: number;
  py: number;
  hex: string;
};

interface EyeDropperResult {
  sRGBHex: string;
}

interface EyeDropperConstructor {
  new (): { open: () => Promise<EyeDropperResult> };
}

const suscripcionVacia = () => () => {};

function rgbAHex(r: number, g: number, b: number): string {
  const aHex = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, '0');
  return `#${aHex(r)}${aHex(g)}${aHex(b)}`.toUpperCase();
}

function muestrearColorPromedio(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  ancho: number,
  alto: number,
  radio: number
): string {
  const x0 = Math.max(0, Math.floor(cx) - radio);
  const y0 = Math.max(0, Math.floor(cy) - radio);
  const x1 = Math.min(ancho - 1, Math.floor(cx) + radio);
  const y1 = Math.min(alto - 1, Math.floor(cy) + radio);
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const data = ctx.getImageData(x0, y0, w, h).data;

  let r = 0;
  let g = 0;
  let b = 0;
  let total = 0;

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    r += data[i];
    g += data[i + 1];
    b += data[i + 2];
    total += 1;
  }

  if (total === 0) return '#D8A39D';
  return rgbAHex(r / total, g / total, b / total);
}

export function SelectorColorFoto({
  imagenUrl,
  colorActual,
  onElegirColor,
}: SelectorColorFotoProps) {
  const [abierto, setAbierto] = useState(false);
  const [suavizarMuestra, setSuavizarMuestra] = useState(true);
  const [estadoCarga, setEstadoCarga] = useState<EstadoCarga | null>(null);
  const [muestra, setMuestra] = useState<MuestraLupa | null>(null);
  const [ultimoCapturado, setUltimoCapturado] = useState<string | null>(null);
  const [errorEyeDropper, setErrorEyeDropper] = useState<string | null>(null);

  const soportaEyeDropper = useSyncExternalStore(
    suscripcionVacia,
    () => typeof window !== 'undefined' && 'EyeDropper' in window,
    () => false
  );

  const canvasFuenteRef = useRef<HTMLCanvasElement | null>(null);
  const canvasLupaRef = useRef<HTMLCanvasElement | null>(null);
  const imagenDomRef = useRef<HTMLImageElement | null>(null);

  const esLocal =
    imagenUrl.startsWith('blob:') || imagenUrl.startsWith('data:');

  const cargaActual = estadoCarga?.url === imagenUrl ? estadoCarga : null;
  const cargando = abierto && !cargaActual;
  const listo = Boolean(cargaActual?.listo);
  const errorCarga = cargaActual?.error ?? null;
  const muestraActiva =
    abierto && listo && muestra?.url === imagenUrl ? muestra : null;

  useEffect(() => {
    if (!abierto || !imagenUrl) return;
    let cancelado = false;

    const img = new Image();
    if (!esLocal) {
      img.crossOrigin = 'anonymous';
    }

    img.onload = () => {
      if (cancelado) return;

      const maxLado = 1200;
      const escala = Math.min(
        1,
        maxLado / Math.max(img.naturalWidth || 1, img.naturalHeight || 1)
      );
      const ancho = Math.max(1, Math.round(img.naturalWidth * escala));
      const alto = Math.max(1, Math.round(img.naturalHeight * escala));

      const canvas = document.createElement('canvas');
      canvas.width = ancho;
      canvas.height = alto;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });

      if (!ctx) {
        setEstadoCarga({
          url: imagenUrl,
          listo: false,
          error: 'Tu navegador no permitió analizar los colores de esta foto.',
        });
        return;
      }

      ctx.drawImage(img, 0, 0, ancho, alto);

      try {
        ctx.getImageData(0, 0, 1, 1);
      } catch {
        setEstadoCarga({
          url: imagenUrl,
          listo: false,
          error:
            'El servidor de la imagen bloqueó la lectura directa (CORS). Vuelve a subir la foto desde tu dispositivo o usa el cuentagotas del navegador.',
        });
        return;
      }

      canvasFuenteRef.current = canvas;
      setEstadoCarga({ url: imagenUrl, listo: true, error: null });
    };

    img.onerror = () => {
      if (cancelado) return;
      setEstadoCarga({
        url: imagenUrl,
        listo: false,
        error:
          'No se pudo cargar la foto en la lupa. Intenta subirla de nuevo o usa el selector manual.',
      });
    };

    img.src = imagenUrl;

    return () => {
      cancelado = true;
    };
  }, [abierto, imagenUrl, esLocal]);

  useEffect(() => {
    if (!muestraActiva) return;
    const lupa = canvasLupaRef.current;
    const fuente = canvasFuenteRef.current;
    if (!lupa || !fuente) return;

    const ctx = lupa.getContext('2d');
    if (!ctx) return;

    const size = lupa.width;
    const ladoFuente = Math.max(
      18,
      Math.round(Math.min(fuente.width, fuente.height) * 0.08)
    );
    const half = ladoFuente / 2;

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#F5EFE8';
    ctx.fillRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = false;

    const sx = Math.max(0, muestraActiva.px - half);
    const sy = Math.max(0, muestraActiva.py - half);
    const ex = Math.min(fuente.width, muestraActiva.px + half);
    const ey = Math.min(fuente.height, muestraActiva.py + half);
    const sw = ex - sx;
    const sh = ey - sy;

    if (sw > 0 && sh > 0) {
      const escala = size / ladoFuente;
      const dx = (sx - (muestraActiva.px - half)) * escala;
      const dy = (sy - (muestraActiva.py - half)) * escala;
      const dw = sw * escala;
      const dh = sh * escala;
      ctx.drawImage(fuente, sx, sy, sw, sh, dx, dy, dw, dh);
    }
  }, [muestraActiva]);

  const calcularMuestra = useCallback(
    (e: ReactPointerEvent<HTMLImageElement>): MuestraLupa | null => {
      const imgEl = imagenDomRef.current;
      const fuente = canvasFuenteRef.current;
      if (!imgEl || !fuente || !listo) return null;

      const rect = imgEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;

      const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const relY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      const px = Math.max(
        0,
        Math.min(fuente.width - 1, Math.round(relX * (fuente.width - 1)))
      );
      const py = Math.max(
        0,
        Math.min(fuente.height - 1, Math.round(relY * (fuente.height - 1)))
      );

      const ctx = fuente.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;

      const radio = suavizarMuestra ? 2 : 0;
      const hex = muestrearColorPromedio(
        ctx,
        px,
        py,
        fuente.width,
        fuente.height,
        radio
      );

      return {
        url: imagenUrl,
        xPct: relX * 100,
        yPct: relY * 100,
        px,
        py,
        hex,
      };
    },
    [imagenUrl, listo, suavizarMuestra]
  );

  function manejarPointerMove(e: ReactPointerEvent<HTMLImageElement>) {
    const m = calcularMuestra(e);
    if (m) setMuestra(m);
  }

  function manejarPointerDown(e: ReactPointerEvent<HTMLImageElement>) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const m = calcularMuestra(e);
    if (!m) return;
    setMuestra(m);

    if (e.pointerType === 'mouse') {
      onElegirColor(m.hex);
      setUltimoCapturado(m.hex);
    } else {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Algunos navegadores no requieren captura explícita
      }
    }
  }

  function manejarPointerUp(e: ReactPointerEvent<HTMLImageElement>) {
    if (e.pointerType === 'mouse') return;

    const m = calcularMuestra(e) ?? muestraActiva;
    if (m) {
      onElegirColor(m.hex);
      setUltimoCapturado(m.hex);
    }
    setMuestra(null);
  }

  async function usarEyeDropper() {
    setErrorEyeDropper(null);
    const win = window as unknown as { EyeDropper?: EyeDropperConstructor };
    if (!win.EyeDropper) return;

    try {
      const eye = new win.EyeDropper();
      const resultado = await eye.open();
      if (resultado?.sRGBHex) {
        const hex = resultado.sRGBHex.toUpperCase();
        onElegirColor(hex);
        setUltimoCapturado(hex);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setErrorEyeDropper('No se pudo abrir el cuentagotas del navegador.');
    }
  }

  return (
    <div className="space-y-2 rounded-xl border border-[#D5BEA5] bg-[#FAF7F4] p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setAbierto((prev) => !prev);
              setMuestra(null);
              setErrorEyeDropper(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium transition ${
              abierto
                ? 'bg-[#96644B] text-white hover:bg-[#B89274]'
                : 'border border-[#96644B] bg-white text-[#96644B] hover:bg-[#F5EFE8]'
            }`}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="h-3.5 w-3.5"
            >
              <circle cx="11" cy="11" r="7" />
              <path strokeLinecap="round" d="m20 20-3.5-3.5" />
            </svg>
            {abierto ? 'Cerrar lupa' : 'Tomar tono con lupa'}
          </button>

          {soportaEyeDropper && (
            <button
              type="button"
              onClick={() => void usarEyeDropper()}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#B89274] bg-white px-3 py-1 text-[11px] font-medium text-[#96644B] transition hover:bg-[#F5EFE8]"
            >
              Cuentagotas
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 text-[11px]">
          <span
            className="inline-block h-4 w-4 rounded-full border border-[#B89274]"
            style={{ backgroundColor: colorActual }}
          />
          <span className="font-mono font-semibold text-[#96644B]">
            {colorActual.toUpperCase()}
          </span>
          {ultimoCapturado && (
            <span className="rounded-full bg-[#EAE0D5] px-2 py-0.5 text-[10px] font-medium text-[#96644B]">
              Capturado: {ultimoCapturado}
            </span>
          )}
        </div>
      </div>

      {errorEyeDropper && (
        <p className="text-[11px] text-red-700">{errorEyeDropper}</p>
      )}

      {abierto && (
        <div className="space-y-2 border-t border-[#D5BEA5]/70 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#96644B]/80">
            <span>
              Mueve la lupa sobre la foto y haz clic (o suelta el dedo en celular)
              para capturar el color.
            </span>
            <label className="flex cursor-pointer items-center gap-1.5 font-medium text-[#96644B]">
              <input
                type="checkbox"
                checked={suavizarMuestra}
                onChange={(e) => setSuavizarMuestra(e.target.checked)}
              />
              Suavizar muestra (5×5 px)
            </label>
          </div>

          {cargando && (
            <p className="rounded-lg bg-[#F5EFE8] px-3 py-2 text-[11px] text-[#96644B]/75">
              Preparando lupa sobre la imagen...
            </p>
          )}

          {errorCarga && (
            <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
              {errorCarga}
            </p>
          )}

          <div className="flex justify-center rounded-xl border border-[#D5BEA5]/70 bg-[#F5EFE8] p-2">
            <div className="relative inline-block max-w-full">
              <img
                ref={imagenDomRef}
                src={imagenUrl}
                alt="Referencia para tomar tono"
                crossOrigin={!esLocal ? 'anonymous' : undefined}
                draggable={false}
                onDragStart={(e) => e.preventDefault()}
                onPointerMove={manejarPointerMove}
                onPointerDown={manejarPointerDown}
                onPointerUp={manejarPointerUp}
                onPointerCancel={() => setMuestra(null)}
                onPointerLeave={() => setMuestra(null)}
                className={`block h-auto max-h-80 w-auto max-w-full select-none rounded-lg ${
                  listo
                    ? 'cursor-crosshair touch-none'
                    : 'cursor-wait opacity-70'
                }`}
              />

              {muestraActiva && (
                <div
                  style={{
                    left: `clamp(52px, ${muestraActiva.xPct}%, calc(100% - 52px))`,
                    top: `${muestraActiva.yPct}%`,
                    transform:
                      muestraActiva.yPct < 38
                        ? 'translate(-50%, 16px)'
                        : 'translate(-50%, calc(-100% - 16px))',
                  }}
                  className="pointer-events-none absolute z-30 flex flex-col items-center gap-1"
                >
                  <div
                    className="relative h-24 w-24 overflow-hidden rounded-full border-4 bg-[#F5EFE8] shadow-xl ring-2 ring-[#96644B]/60"
                    style={{ borderColor: muestraActiva.hex }}
                  >
                    <canvas
                      ref={canvasLupaRef}
                      width={96}
                      height={96}
                      className="h-full w-full"
                    />
                    {/* Mira central */}
                    <span className="absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white shadow-[0_0_0_1px_rgba(0,0,0,0.65)]" />
                  </div>
                  <span className="rounded-full bg-[#96644B] px-2 py-0.5 font-mono text-[10px] font-bold text-white shadow-md">
                    {muestraActiva.hex}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
