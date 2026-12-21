import { useEffect, useState } from 'react';
import { RotateCcw, Trash2, ShieldCheck, Gauge, Sliders, Volume2 } from 'lucide-react';
import type { AppSettings, AspectRatioKey, PerformanceMode, TimerSeconds } from '../types';
import { estimateStorageUsage, formatBytes } from '../services/localMediaStore';
import {
  queryNativeDeviceCapabilities,
  type NativeDeviceSnapshot,
} from '../services/performanceManager';
import {
  getHardwareLayoutInfo,
  type HardwareLayoutInfo,
} from '../services/hardwareControlBridge';
import { SliderControl } from './SliderControl';

interface SettingsViewProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onResetSettings: () => void;
  onClearAllMedia: () => Promise<void>;
}

export function SettingsView({
  settings,
  onUpdateSettings,
  onResetSettings,
  onClearAllMedia,
}: SettingsViewProps) {
  const [usage, setUsage] = useState<{ usedBytes: number; count: number }>({
    usedBytes: 0,
    count: 0,
  });
  const [confirmClear, setConfirmClear] = useState(false);
  const [deviceInfo, setDeviceInfo] = useState<NativeDeviceSnapshot | null>(null);
  const [hwLayout, setHwLayout] = useState<HardwareLayoutInfo | null>(null);

  useEffect(() => {
    estimateStorageUsage().then(setUsage);
    queryNativeDeviceCapabilities().then(setDeviceInfo).catch(() => {});
    getHardwareLayoutInfo().then(setHwLayout).catch(() => {});
  }, []);

  const ToggleRow = ({
    label,
    description,
    checked,
    onToggle,
  }: {
    label: string;
    description: string;
    checked: boolean;
    onToggle: () => void;
  }) => (
    <div className="flex items-center justify-between gap-4 py-3.5 border-b border-white/10 last:border-b-0">
      <div className="min-w-0">
        <p className="text-sm font-medium text-[#F0F1F3]">{label}</p>
        <p className="text-xs text-[#858B94] mt-0.5">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={onToggle}
        className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 border ${
          checked
            ? 'bg-[#F0F1F3] border-[#F0F1F3]'
            : 'bg-white/10 border-white/15'
        }`}
      >
        <span
          className={`block w-4.5 h-4.5 rounded-full transition-transform ${
            checked
              ? 'translate-x-5 bg-[#08090B]'
              : 'translate-x-0 bg-[#C4C8CE]'
          }`}
        />
      </button>
    </div>
  );

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-10 py-6 lg:py-9 space-y-8">
      <div className="flex items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F0F1F3]">
            Ajustes
          </h1>
          <p className="text-sm text-[#C4C8CE] mt-1">
            Configure o comportamento da câmera, qualidade de exportação e armazenamento local.
          </p>
        </div>
        <button
          type="button"
          onClick={onResetSettings}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-button text-xs font-medium whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Padrões</span>
        </button>
      </div>

      {/* Câmera */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-[#F0F1F3]">Câmera</h2>
        <div className="glass-card rounded-2xl px-5 py-2">
          <div className="py-3.5 border-b border-white/10 flex items-center justify-between gap-4 flex-wrap">
            <div>
              <p className="text-sm font-medium text-[#F0F1F3]">Proporção padrão</p>
              <p className="text-xs text-[#858B94] mt-0.5">Enquadramento inicial do visor</p>
            </div>
            <div className="flex gap-1">
              {(['3:4', '4:3', '1:1', '9:16', '16:9'] as AspectRatioKey[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => onUpdateSettings({ defaultAspectRatio: r })}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-mono ${
                    settings.defaultAspectRatio === r ? 'glass-button-active' : 'glass-button'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div className="py-3.5 border-b border-white/10 flex items-center justify-between gap-4 flex-wrap">
            <div>
              <p className="text-sm font-medium text-[#F0F1F3]">Temporizador padrão</p>
              <p className="text-xs text-[#858B94] mt-0.5">Contagem regressiva antes da captura</p>
            </div>
            <div className="flex gap-1">
              {([0, 3, 5, 10] as TimerSeconds[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => onUpdateSettings({ defaultTimer: t })}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono ${
                    settings.defaultTimer === t ? 'glass-button-active' : 'glass-button'
                  }`}
                >
                  {t === 0 ? 'Off' : `${t}s`}
                </button>
              ))}
            </div>
          </div>

          <ToggleRow
            label="Grade de composição"
            description="Exibe a regra dos terços somente no visor ao vivo."
            checked={settings.showGrid}
            onToggle={() => onUpdateSettings({ showGrid: !settings.showGrid })}
          />
          <ToggleRow
            label="Espelhar câmera frontal"
            description="Inverte horizontalmente prévias e selfies."
            checked={settings.mirrorFrontCamera}
            onToggle={() =>
              onUpdateSettings({ mirrorFrontCamera: !settings.mirrorFrontCamera })
            }
          />
          <ToggleRow
            label="Flash visual do obturador"
            description="Breve piscar sutil confirmando a captura da foto."
            checked={settings.shutterFlashEffect}
            onToggle={() =>
              onUpdateSettings({ shutterFlashEffect: !settings.shutterFlashEffect })
            }
          />
          <ToggleRow
            label="Gravar áudio do microfone"
            description="Solicita permissão de microfone somente ao gravar vídeo."
            checked={settings.includeAudioInVideo}
            onToggle={() =>
              onUpdateSettings({ includeAudioInVideo: !settings.includeAudioInVideo })
            }
          />
        </div>
      </section>

      {/* Aparência */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-[#F0F1F3]">Aparência</h2>
        <div className="glass-card rounded-2xl px-5 py-2">
          <ToggleRow
            label="Frosted Blur Effect"
            description="Control the frosted blur appearance across the app. The camera background remains unchanged."
            checked={settings.frostedBlurEnabled !== false}
            onToggle={() =>
              onUpdateSettings({
                frostedBlurEnabled: !(settings.frostedBlurEnabled !== false),
              })
            }
          />
        </div>
      </section>

      {/* Camera Control (Botões físicos de volume) */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-[#C4C8CE]" />
          <h2 className="text-sm font-semibold text-[#F0F1F3]">Camera Control (Botões de Volume)</h2>
        </div>
        <div className="glass-card rounded-2xl px-5 py-2">
          <ToggleRow
            label="Zoom pelos botões de volume"
            description="Quando a câmera estiver aberta no Android, Volume + e - ajustam o zoom em vez do volume do sistema."
            checked={settings.volumeZoomEnabled !== false}
            onToggle={() =>
              onUpdateSettings({
                volumeZoomEnabled: !(settings.volumeZoomEnabled !== false),
              })
            }
          />
          <ToggleRow
            label="Cápsula animada Camera Control"
            description="Permanece totalmente oculta e surge na lateral somente quando um botão físico de volume é pressionado."
            checked={settings.cameraControlCapsuleEnabled !== false}
            onToggle={() =>
              onUpdateSettings({
                cameraControlCapsuleEnabled: !(settings.cameraControlCapsuleEnabled !== false),
              })
            }
          />

          <div className="py-3.5 border-b border-white/10 flex items-center justify-between gap-4 flex-wrap">
            <div>
              <p className="text-sm font-medium text-[#F0F1F3]">Lateral da cápsula</p>
              <p className="text-xs text-[#858B94] mt-0.5">
                Ajuste manual caso os botões do seu aparelho estejam no lado oposto.
              </p>
            </div>
            <div className="flex gap-1">
              {(
                [
                  { id: 'auto', label: 'Auto' },
                  { id: 'right', label: 'Direita' },
                  { id: 'left', label: 'Esquerda' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateSettings({ cameraControlSide: opt.id })}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                    (settings.cameraControlSide || 'auto') === opt.id
                      ? 'glass-button-active'
                      : 'glass-button'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="py-3.5 border-b border-white/10">
            <SliderControl
              label="Posição vertical da cápsula"
              value={settings.cameraControlPositionPct ?? 36}
              min={15}
              max={82}
              defaultValue={36}
              unit="%"
              onChange={(v) => onUpdateSettings({ cameraControlPositionPct: v })}
            />
          </div>

          <p className="py-2.5 text-[11px] text-[#858B94] leading-relaxed">
            {hwLayout?.platform === 'android'
              ? `Dispositivo: ${hwLayout.manufacturer} ${hwLayout.model}. O Android não expõe coordenadas físicas exatas em milímetros dos botões; o alinhamento padrão pode ser ajustado acima.`
              : hwLayout?.platform === 'harmonyos'
                ? `Dispositivo HarmonyOS: ${hwLayout.manufacturer} ${hwLayout.model}. A interceptação física dos botões de volume via ArkWeb ainda aguarda validação em hardware HarmonyOS NEXT.`
                : hwLayout?.platform === 'ios'
                  ? 'No iOS, a interceptação livre dos botões físicos de volume não é permitida pelo sistema.'
                  : 'Na web, o controle físico de volume fica disponível no app nativo Android. Fora da câmera, os botões de volume mantêm o comportamento normal do sistema.'}
          </p>
        </div>
      </section>

      {/* Sons da Câmera */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-[#C4C8CE]" />
            <h2 className="text-sm font-semibold text-[#F0F1F3]">Sons da Câmera</h2>
          </div>
          <button
            type="button"
            onClick={() =>
              onUpdateSettings({
                shutterSoundEnabled: true,
                cameraSoundVolume: 72,
              })
            }
            className="text-[11px] text-[#C4C8CE] hover:text-[#F0F1F3] inline-flex items-center gap-1"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Restaurar som</span>
          </button>
        </div>
        <div className="glass-card rounded-2xl px-5 py-2">
          <ToggleRow
            label="Efeitos sonoros nativos"
            description="Obturador realista ao capturar foto, sinais sutis ao iniciar/parar vídeo e contagem do timer."
            checked={settings.shutterSoundEnabled}
            onToggle={() =>
              onUpdateSettings({ shutterSoundEnabled: !settings.shutterSoundEnabled })
            }
          />
          <div className="py-3.5 border-b border-white/10">
            <SliderControl
              label="Volume dos sons da câmera"
              value={settings.cameraSoundVolume ?? 72}
              min={0}
              max={100}
              defaultValue={72}
              unit="%"
              onChange={(v) => onUpdateSettings({ cameraSoundVolume: v })}
            />
          </div>
          <p className="py-2.5 text-[11px] text-[#858B94] leading-relaxed">
            Respeita o modo silencioso e vibratório do Android quando disponível. Nenhum som é
            reproduzido em menus, filtros ou navegação comum.
          </p>
        </div>
      </section>

      {/* Desempenho */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Gauge className="w-4 h-4 text-[#C4C8CE]" />
          <h2 className="text-sm font-semibold text-[#F0F1F3]">Desempenho</h2>
        </div>
        <div className="glass-card rounded-2xl px-5 py-2">
          <div className="py-3.5 border-b border-white/10 space-y-3">
            <div>
              <p className="text-sm font-medium text-[#F0F1F3]">Modo de Desempenho</p>
              <p className="text-xs text-[#858B94] mt-0.5">
                Ajusta automaticamente resolução interna, taxa de rastreamento AR, codec de vídeo e
                overlays conforme o hardware real do aparelho.
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'auto', label: 'Automático', hint: 'Recomendado · adapta por FPS, RAM e calor' },
                  { id: 'performance', label: 'Economia', hint: 'Economia de bateria e máxima fluidez' },
                  { id: 'balanced', label: 'Equilibrado', hint: 'Boa nitidez com uso moderado' },
                  { id: 'quality', label: 'Máximo', hint: 'Fidelidade máxima suportada' },
                ] as Array<{ id: PerformanceMode; label: string; hint: string }>
              ).map((opt) => {
                const active = (settings.performanceMode || 'auto') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ performanceMode: opt.id })}
                    className={`px-3 py-2.5 rounded-xl text-left border transition-colors ${
                      active
                        ? 'bg-[#F0F1F3] text-[#08090B] border-[#F0F1F3]'
                        : 'bg-white/[0.04] text-[#F0F1F3] border-white/10 hover:bg-white/[0.08]'
                    }`}
                  >
                    <p className="text-xs font-semibold">{opt.label}</p>
                    <p
                      className={`text-[10px] mt-0.5 leading-tight ${
                        active ? 'text-[#292D33]' : 'text-[#858B94]'
                      }`}
                    >
                      {opt.hint}
                    </p>
                  </button>
                );
              })}
            </div>
            {(settings.performanceMode || 'auto') === 'quality' && (
              <p className="text-[11px] text-[#C4C8CE] leading-relaxed">
                Desempenho Máximo pode aumentar o consumo de bateria e o aquecimento do aparelho,
                e nunca força recursos não suportados pelo hardware.
              </p>
            )}
          </div>

          <ToggleRow
            label="Indicador de nível do horizonte"
            description="Exibe guia discreta de alinhamento horizontal no visor usando sensores do aparelho."
            checked={Boolean(settings.showLevelIndicator)}
            onToggle={() =>
              onUpdateSettings({ showLevelIndicator: !settings.showLevelIndicator })
            }
          />

          {deviceInfo && (
            <div className="py-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11px]">
              <div>
                <p className="text-[#858B94]">Perfil detectado</p>
                <p className="font-mono text-[#F0F1F3] mt-0.5 uppercase">
                  {deviceInfo.recommendedProfile}
                </p>
              </div>
              <div>
                <p className="text-[#858B94]">Núcleos CPU</p>
                <p className="font-mono text-[#F0F1F3] mt-0.5">{deviceInfo.cpuCores}</p>
              </div>
              <div>
                <p className="text-[#858B94]">Memória</p>
                <p className="font-mono text-[#F0F1F3] mt-0.5">
                  {deviceInfo.totalMemoryMb
                    ? `${(deviceInfo.totalMemoryMb / 1024).toFixed(1)} GB`
                    : deviceInfo.jsHeapUsedMb !== null
                      ? `${deviceInfo.jsHeapUsedMb} MB JS`
                      : 'N/D'}
                </p>
              </div>
              <div>
                <p className="text-[#858B94]">Estado térmico</p>
                <p className="font-mono text-[#F0F1F3] mt-0.5 capitalize">
                  {deviceInfo.thermalStatus === 'unknown' ? 'N/D' : deviceInfo.thermalStatus}
                </p>
              </div>
              <div>
                <p className="text-[#858B94]">Tela / Taxa</p>
                <p className="font-mono text-[#F0F1F3] mt-0.5">
                  {deviceInfo.refreshRateHz ? `${deviceInfo.refreshRateHz} Hz` : 'N/D'}
                </p>
              </div>
              <div>
                <p className="text-[#858B94]">Bateria / Economia</p>
                <p className="font-mono text-[#F0F1F3] mt-0.5">
                  {deviceInfo.batteryLevelPct !== null ? `${deviceInfo.batteryLevelPct}%` : 'N/D'}
                  {deviceInfo.isPowerSaveMode ? ' · Eco' : ''}
                </p>
              </div>
              <div>
                <p className="text-[#858B94]">Encoders HW</p>
                <p className="font-mono text-[#F0F1F3] mt-0.5">
                  {[
                    deviceInfo.hardwareAvcEncoder ? 'H.264' : '',
                    deviceInfo.hardwareHevcEncoder ? 'HEVC' : '',
                    deviceInfo.hardwareVp9Encoder ? 'VP9' : '',
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'Web/N/D'}
                </p>
              </div>
              <div>
                <p className="text-[#858B94]">Sensor Profundidade</p>
                <p className="font-mono text-[#F0F1F3] mt-0.5">
                  {deviceInfo.hasDepthSensor ? 'Opcional (ok)' : 'Não exigido'}
                </p>
              </div>
              {deviceInfo.gpuRenderer && (
                <div className="col-span-2 sm:col-span-4 pt-1 border-t border-white/5">
                  <p className="text-[#858B94]">GPU / Renderer (WebGL)</p>
                  <p className="font-mono text-[#C4C8CE] mt-0.5 truncate" title={deviceInfo.gpuRenderer}>
                    {deviceInfo.gpuRenderer}
                    {deviceInfo.webgl2Supported ? ' · WebGL2' : ' · WebGL1'}
                  </p>
                </div>
              )}
              {(deviceInfo.manufacturer || deviceInfo.model || deviceInfo.osVersion) && (
                <div className="col-span-2 sm:col-span-4">
                  <p className="text-[#858B94]">Sistema / Modelo</p>
                  <p className="font-mono text-[#C4C8CE] mt-0.5">
                    {[deviceInfo.manufacturer, deviceInfo.model, deviceInfo.osVersion]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Captura e Exportação */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-[#F0F1F3]">Captura e Exportação</h2>
        <div className="glass-card rounded-2xl px-5 py-2">
          <ToggleRow
            label="Imprimir carimbo de data"
            description="Adiciona data discreta opcional às fotos e vídeos capturados."
            checked={settings.dateStampEnabled}
            onToggle={() =>
              onUpdateSettings({ dateStampEnabled: !settings.dateStampEnabled })
            }
          />

          <div className="py-3.5 border-b border-white/10 flex items-center justify-between gap-4 flex-wrap">
            <div>
              <p className="text-sm font-medium text-[#F0F1F3]">Formato da data</p>
              <p className="text-xs text-[#858B94] mt-0.5">Estilo do carimbo quando ativado</p>
            </div>
            <div className="flex gap-1">
              {(['DD.MM.YY', 'YY MM DD', 'MMM DD YYYY'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => onUpdateSettings({ dateStampFormat: fmt })}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-mono ${
                    settings.dateStampFormat === fmt ? 'glass-button-active' : 'glass-button'
                  }`}
                >
                  {fmt}
                </button>
              ))}
            </div>
          </div>

          <ToggleRow
            label="Incluir borda instantânea"
            description="Adiciona moldura branca clássica apenas quando ativado manualmente."
            checked={settings.includeBorderInExport}
            onToggle={() =>
              onUpdateSettings({
                includeBorderInExport: !settings.includeBorderInExport,
              })
            }
          />

          <div className="py-3.5 border-b border-white/10 flex items-center justify-between gap-4 flex-wrap">
            <div>
              <p className="text-sm font-medium text-[#F0F1F3]">Formato de foto</p>
              <p className="text-xs text-[#858B94] mt-0.5">Extensão utilizada ao salvar e exportar</p>
            </div>
            <div className="flex gap-1">
              {([
                { id: 'image/jpeg', label: 'JPEG' },
                { id: 'image/png', label: 'PNG' },
                { id: 'image/webp', label: 'WebP' },
              ] as const).map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  onClick={() => onUpdateSettings({ exportFormat: fmt.id })}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                    settings.exportFormat === fmt.id ? 'glass-button-active' : 'glass-button'
                  }`}
                >
                  {fmt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="py-3.5 border-b border-white/10">
            <SliderControl
              label="Qualidade de exportação"
              value={Math.round(settings.exportQuality * 100)}
              min={70}
              max={100}
              defaultValue={92}
              unit="%"
              onChange={(v) => onUpdateSettings({ exportQuality: v / 100 })}
            />
          </div>

          <div className="py-3.5 border-b border-white/10 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#F0F1F3]">Resolução de foto</p>
              <p className="text-xs text-[#858B94] mt-0.5">
                {settings.photoResolutionTier === 'max'
                  ? 'Máxima suportada pela câmera atual'
                  : settings.photoResolutionTier === 'standard'
                    ? 'Equilíbrio rápido'
                    : 'Alta resolução equilibrada'}
              </p>
            </div>
            <div className="flex gap-1">
              {([
                { id: 'standard', label: 'Padrão' },
                { id: 'high', label: 'Alta' },
                { id: 'max', label: 'Máx.' },
              ] as const).map((tier) => (
                <button
                  key={tier.id}
                  type="button"
                  onClick={() => onUpdateSettings({ photoResolutionTier: tier.id })}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium ${
                    (settings.photoResolutionTier || 'high') === tier.id
                      ? 'glass-button-active'
                      : 'glass-button'
                  }`}
                >
                  {tier.label}
                </button>
              ))}
            </div>
          </div>

          <div className="py-3.5 border-b border-white/10 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#F0F1F3]">Resolução de vídeo padrão</p>
              <p className="text-xs text-[#858B94] mt-0.5">
                Ajuste completo (2K, UHD, FPS) disponível direto na barra da Câmera
              </p>
            </div>
            <div className="flex gap-1">
              {(['720p', '1080p'] as const).map((res) => (
                <button
                  key={res}
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      videoResolution: res,
                      videoQualityPreset: res === '1080p' ? 'fhd' : 'hd',
                      videoAutoQuality: false,
                    })
                  }
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono ${
                    settings.videoResolution === res ? 'glass-button-active' : 'glass-button'
                  }`}
                >
                  {res}
                </button>
              ))}
            </div>
          </div>

          <ToggleRow
            label="Salvar capturas na Galeria"
            description="Armazena localmente em IndexedDB em vez de baixar na hora."
            checked={settings.autoSaveCaptures}
            onToggle={() =>
              onUpdateSettings({ autoSaveCaptures: !settings.autoSaveCaptures })
            }
          />
        </div>
      </section>

      {/* Privacidade e Armazenamento */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-[#F0F1F3]">Privacidade e Armazenamento Local</h2>
        <div className="glass-card rounded-2xl p-5 space-y-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-[#F0F1F3] shrink-0 mt-0.5" />
            <p className="text-xs text-[#C4C8CE] leading-relaxed">
              O VibeVerse processa fotos, filtros WebGL, vídeos e sua galeria exclusivamente no navegador. Nenhuma mídia pessoal é enviada para servidores externos.
            </p>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-white/10">
            <div className="text-xs">
              <span className="text-[#858B94]">Armazenado localmente</span>
              <span className="ml-2 font-mono tabular-nums text-[#F0F1F3]">
                {usage.count} {usage.count === 1 ? 'item' : 'itens'} · {formatBytes(usage.usedBytes)}
              </span>
            </div>

            {confirmClear ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-3 py-1.5 rounded-lg text-xs glass-button"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await onClearAllMedia();
                    setUsage({ usedBytes: 0, count: 0 });
                    setConfirmClear(false);
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-[#F0F1F3] bg-rose-600 hover:bg-rose-500"
                >
                  Confirmar
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={usage.count === 0}
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg glass-button text-xs font-medium disabled:opacity-35"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Limpar galeria</span>
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
