// Implementação da v4 (CriarLojaV4): antes morava na rota da versão antiga (src/app/(main)/criar-loja/page.tsx); a rota antiga agora só reexporta.
// src/app/(main)/criar-loja/page.tsx
"use client";

import { cropOnPick } from '@/lib/imageCrop'
import { addLeafletCredits } from '@/lib/mapCredits';
import { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import LocationPicker from "@/components/LocationPicker";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import { getCurrentPosition as getNativeCurrentPosition } from "@/lib/nativeGeolocation";
import {
  Camera,
  MapPinned,
  CheckCircle2,
  AlertCircle,
  Search,
  ArrowLeft,
} from "lucide-react";
import { Spinner } from '@/components/Spinner'
import { toast } from "@/lib/toast";
import { createSquareImage } from "@/lib/image";
import { useProfile } from "@/app/contexts/ProfileContext";
import Header from '@/components/Header';
import { categorias } from "@/lib/categorias";
import { checkSlugAvailability, getSlugSuggestions, sanitizeSlug } from "@/lib/slugUtils";
import { useTheme } from "@/app/contexts/theme";
import LinkListInput, { type LinkRow } from "@/components/v3/LinkListInput";
import { linksFromRows } from "@/lib/storeLinks";
import StoreModelPicker from "@/components/v3/StoreModelPicker";
import { STORE_MODELS, suggestModelForCategory, type StoreModel } from "@/lib/storeModel";

// Filtra as categorias para remover "Social"
const CATEGORIAS_LOJAS = categorias.filter(cat => cat.slug !== 'social');

// Cache para geocodificação
const geocodeCache: Map<string, { lat: number; lng: number; address: string } | null> = new Map();
const reverseGeocodeCache: Map<string, string> = new Map();

async function geocodeAddress(query: string): Promise<{ lat: number; lng: number; address: string } | null> {
  const key = query.toLowerCase().trim();
  if (geocodeCache.has(key)) return geocodeCache.get(key)!;

  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=1&addressdetails=1`,
      { headers: { 'User-Agent': 'iUserApp/1.0', 'Accept-Language': 'pt-BR' } }
    );
    if (!res.ok) throw new Error('Erro');
    const data = await res.json();

    if (data?.length > 0) {
      const result = {
        lat: parseFloat(data[0].lat),
        lng: parseFloat(data[0].lon),
        address: data[0].display_name || query
      };
      geocodeCache.set(key, result);
      return result;
    }
    geocodeCache.set(key, null);
    return null;
  } catch {
    return null;
  }
}

async function reverseGeocode(lat: number, lng: number): Promise<{
  fullAddress: string;
  streetDisplay: string;
  extractedNumber: string;
}> {
  const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;

  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&addressdetails=1`,
      { headers: { 'User-Agent': 'iUserApp/1.0', 'Accept-Language': 'pt-BR' } }
    );
    if (!res.ok) throw new Error('Erro');
    const data = await res.json();

    let formatted = '';
    let extractedNumber = '';

    if (data?.address) {
      const addr = data.address;
      const street = addr.road || addr.street || '';
      const number = addr.house_number || '';
      const neighbourhood = addr.neighbourhood || addr.suburb || addr.district || '';
      const city = addr.city || addr.town || addr.municipality || '';
      const state = addr.state || '';

      extractedNumber = number;

      const parts = [];
      if (street) {
        parts.push(number ? `${street}, ${number}` : street);
      }
      if (neighbourhood) parts.push(neighbourhood);
      if (city) parts.push(city);
      if (state) parts.push(state);

      formatted = parts.length > 0 ? parts.join(', ') : data.display_name || '';
    }

    if (!formatted) {
      formatted = data?.display_name || '';
    }

    if (!formatted) {
      formatted = `Local (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
    }

    reverseGeocodeCache.set(key, formatted);

    return {
      fullAddress: formatted,
      streetDisplay: extractStreetDisplay(formatted),
      extractedNumber
    };
  } catch {
    const fallback = `Local (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
    reverseGeocodeCache.set(key, fallback);
    return { fullAddress: fallback, streetDisplay: fallback, extractedNumber: '' };
  }
}

function extractStreetDisplay(fullAddress: string): string {
  if (fullAddress.startsWith('Local (')) return fullAddress;
  const parts = fullAddress.split(',');
  return parts[0].trim();
}

export default function CriarLoja({ v4 = false }: { v4?: boolean } = {}) {
  const router = useRouter();
  const { colors } = useTheme();
  // v4: só o desenho muda (a lógica é a mesma)
  const claro4 = useTheme((s) => s.current) === 'claro-v4';
  const { userId, loading: profileLoading, avatarUrl: contextAvatarUrl } = useProfile();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  // O container do mapa só existe depois de montar: guardamos em state pra o efeito reagir.
  const [mapEl, setMapEl] = useState<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<any>(null);
  const movableMarkerRef = useRef<any>(null);
  const isMovingRef = useRef(false);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const initializedRef = useRef(false);

  const [loading, setLoading] = useState(false);
  const [loadingLocation, setLoadingLocation] = useState(false);
  const [slugStatus, setSlugStatus] = useState<"idle" | "checking" | "available" | "taken">("idle");
  const [storeSlugSuggestions, setStoreSlugSuggestions] = useState<string[]>([]);

  const [name, setName] = useState("");
  const [storeSlug, setStoreSlug] = useState("");
  const [description, setDescription] = useState("");
  // ?categoria=<slug> (vindo de "Explore lojas por categoria"): já chega com a categoria escolhida
  const [selectedCategorySlug, setSelectedCategorySlug] = useState(() => {
    if (typeof window === 'undefined') return "";
    const wanted = new URLSearchParams(window.location.search).get('categoria') || "";
    return CATEGORIAS_LOJAS.some(c => c.slug === wanted) ? wanted : "";
  });
  const [whatsapp, setWhatsapp] = useState("");
  const [whatsappError, setWhatsappError] = useState("");
  // Links da loja (texto + endereço): aparecem embaixo da descrição na página da loja
  const [linkRows, setLinkRows] = useState<LinkRow[]>([]);
  // Modelo da loja (produtos / atendimento / mista): muda o botão central da página. A agenda liga junto nos modelos de atendimento.
  const [storeModel, setStoreModel] = useState<StoreModel>('products');
  const modelTouchedRef = useRef(false);
  const [agendaOn, setAgendaOn] = useState(true);

  const [selectedPosition, setSelectedPosition] = useState<{ lat: number; lng: number }>({
    lat: -15.7801,
    lng: -47.9292
  });
  const [address, setAddress] = useState("");
  const [addressNumber, setAddressNumber] = useState("");
  const [addressComplement, setAddressComplement] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [resolvingAddress, setResolvingAddress] = useState(false);
  const [locationError, setLocationError] = useState("");
  const [mapReady, setMapReady] = useState(false);
  const [hasPicked, setHasPicked] = useState(false);
  const [showLocationPicker, setShowLocationPicker] = useState(false);
  const gpsAskedRef = useRef(false);
  const [showLocationConfirm, setShowLocationConfirm] = useState(false);
  const [pendingAddress, setPendingAddress] = useState("");
  const [pendingNumber, setPendingNumber] = useState("");

  const [imageFile, setImageFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  const [currentUserSlug, setCurrentUserSlug] = useState<string | null>(null);
  const [currentUserAvatar, setCurrentUserAvatar] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    const loadUser = async () => {
      const { data: profile } = await supabase
        .from("profiles")
        .select("profileSlug, avatar_url")
        .eq("id", userId)
        .single();
      if (profile) {
        setCurrentUserSlug(profile.profileSlug);
        if (profile.avatar_url) {
          const { data } = supabase.storage.from("avatars").getPublicUrl(profile.avatar_url);
          setCurrentUserAvatar(data.publicUrl);
        }
      }
    };
    loadUser();
  }, [userId]);

  useEffect(() => {
    if (contextAvatarUrl && !currentUserAvatar) {
      setCurrentUserAvatar(contextAvatarUrl);
    }
  }, [contextAvatarUrl, currentUserAvatar]);

  // O nome já chega sugerido: "Loja do <seu @>". Dá para trocar; o link (username) acompanha o nome e, se estiver em uso, sugere outros.
  const nameTouchedRef = useRef(false);
  useEffect(() => {
    if (currentUserSlug && !nameTouchedRef.current && !name) setName(`Loja do ${currentUserSlug}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUserSlug]);

  useEffect(() => {
    if (!name) {
      setStoreSlug("");
      return;
    }
    setStoreSlug(sanitizeSlug(name));
  }, [name]);

  useEffect(() => {
    if (!storeSlug) {
      setSlugStatus("idle");
      setStoreSlugSuggestions([]);
      return;
    }

    const check = async () => {
      setSlugStatus("checking");
      const result = await checkSlugAvailability(storeSlug, { skipProductCheck: true });
      if (!result.available) {
        setSlugStatus("taken");
        const sugs = await getSlugSuggestions(storeSlug, 3, { skipProductCheck: true });
        setStoreSlugSuggestions(sugs);
      } else {
        setSlugStatus("available");
        setStoreSlugSuggestions([]);
      }
    };

    const timer = setTimeout(check, 600);
    return () => clearTimeout(timer);
  }, [storeSlug]);

  useEffect(() => {
    if (!imageFile) return;
    const url = URL.createObjectURL(imageFile);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);

  useEffect(() => {
    if (typeof window === 'undefined' || !mapEl || initializedRef.current) return;

    initializedRef.current = true;

    const initMap = async () => {
      const L = (await import('leaflet')).default;
      await import('leaflet/dist/leaflet.css');

      delete (L.Icon.Default.prototype as any)._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: '',
        iconUrl: '',
        shadowUrl: '',
      });

      const map = L.map(mapEl, {
        center: [selectedPosition.lat, selectedPosition.lng],
        zoom: 4,
        zoomControl: true,
        attributionControl: false,
      });
      addLeafletCredits(L, map);   // crédito do OpenStreetMap (lib/mapCredits)

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
      }).addTo(map);

      const orangeIcon = L.divIcon({
        className: '',
        html: `<div style="width: 36px; height: 36px; position: relative;">
          <svg width="36" height="36" viewBox="0 0 24 36" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter: drop-shadow(0 2px 4px rgba(0,0,0,0.3));">
            <path d="M12 0C5.383 0 0 5.383 0 12c0 9 12 24 12 24s12-15 12-24C24 5.383 18.617 0 12 0z" fill="#F97316" stroke="white" stroke-width="2.5"/>
            <circle cx="12" cy="12" r="5" fill="white"/>
          </svg>
        </div>`,
        iconSize: [36, 36],
        iconAnchor: [18, 36],
      });

      const movableMarker = L.marker([selectedPosition.lat, selectedPosition.lng], {
        icon: orangeIcon,
        draggable: true,
        zIndexOffset: 1000
      }).addTo(map);

      movableMarker.on('dragend', () => {
        const pos = movableMarker.getLatLng();
        const newPos = { lat: pos.lat, lng: pos.lng };
        setSelectedPosition(newPos);
        setHasPicked(true);

        setResolvingAddress(true);
        setLocationError('');
        reverseGeocode(newPos.lat, newPos.lng).then(result => {
          setAddress(result.fullAddress);
          if (result.extractedNumber && !addressNumber) {
            setAddressNumber(result.extractedNumber);
          }
          setResolvingAddress(false);
        });
      });

      mapInstanceRef.current = map;
      movableMarkerRef.current = movableMarker;

      map.on('moveend', () => {
        if (isMovingRef.current) {
          isMovingRef.current = false;
          return;
        }

        const center = map.getCenter();
        const newPos = { lat: center.lat, lng: center.lng };
        movableMarker.setLatLng([newPos.lat, newPos.lng]);
        setSelectedPosition(newPos);
        setHasPicked(true);

        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current);
        }

        setResolvingAddress(true);
        setLocationError('');

        debounceTimerRef.current = setTimeout(async () => {
          try {
            const result = await reverseGeocode(newPos.lat, newPos.lng);
            setAddress(result.fullAddress);
            if (result.extractedNumber && !addressNumber) {
              setAddressNumber(result.extractedNumber);
            }
          } catch (err) {
            const fallback = `Local (${newPos.lat.toFixed(4)}, ${newPos.lng.toFixed(4)})`;
            setAddress(fallback);
          } finally {
            setResolvingAddress(false);
          }
        }, 500);
      });

      setMapReady(true);
    };

    initMap();

    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
      initializedRef.current = false;
      setMapReady(false);
    };
  }, [mapEl]);

  const flyTo = useCallback((lat: number, lng: number) => {
    if (!mapInstanceRef.current || !movableMarkerRef.current) return;

    isMovingRef.current = true;
    mapInstanceRef.current.flyTo([lat, lng], 16, { duration: 0.8 });
    movableMarkerRef.current.setLatLng([lat, lng]);
  }, []);

  // Ao entrar, pede a permissão de localização e já coloca o pin onde a
  // pessoa está. Se negar, o mapa continua utilizável: ela arrasta o pin.
  useEffect(() => {
    if (!mapReady || gpsAskedRef.current) return;
    gpsAskedRef.current = true;
    getNativeCurrentPosition(
      async (pos) => {
        const newPos = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setSelectedPosition(newPos);
        setHasPicked(true);
        if (mapInstanceRef.current && movableMarkerRef.current) {
          isMovingRef.current = true;
          mapInstanceRef.current.flyTo([newPos.lat, newPos.lng], 17, { duration: 0.8 });
          movableMarkerRef.current.setLatLng([newPos.lat, newPos.lng]);
        }
        setResolvingAddress(true);
        try {
          const result = await reverseGeocode(newPos.lat, newPos.lng);
          setAddress(result.fullAddress);
          if (result.extractedNumber) setAddressNumber(prev => prev || result.extractedNumber);
        } catch {
          setAddress(`Local (${newPos.lat.toFixed(4)}, ${newPos.lng.toFixed(4)})`);
        } finally {
          setResolvingAddress(false);
        }
      },
      () => {
        setLocationError('Sem acesso à sua localização. Arraste o pin no mapa ou escreva o endereço.');
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }, [mapReady]);

  const handleSearchAddress = async () => {
    if (!searchQuery.trim()) return;

    setLoadingLocation(true);
    setLocationError('');

    const result = await geocodeAddress(searchQuery.trim());

    if (result) {
      setSelectedPosition({ lat: result.lat, lng: result.lng });
      setHasPicked(true);
      flyTo(result.lat, result.lng);
      setPendingAddress(result.address);
      setPendingNumber('');
      setShowLocationConfirm(true);
    } else {
      setLocationError('Endereço não encontrado.');
    }

    setLoadingLocation(false);
  };

  // Sem busca automática enquanto digita: com endereços longos, uma pausa
  // no meio da digitação (ex: parou pra pensar no número) já disparava a
  // busca com o endereço incompleto. Busca só ao apertar Enter ou "Ir".

  const handleConfirmLocation = () => {
    setAddress(pendingAddress);
    setLocationError('');
    if (pendingNumber) {
      setAddressNumber(prev => prev || pendingNumber);
    }
    setShowLocationConfirm(false);
    setPendingAddress('');
    setPendingNumber('');
    setSearchQuery('');
  };

  const handleRejectLocation = () => {
    setShowLocationConfirm(false);
    setPendingAddress('');
    setPendingNumber('');
    setSearchQuery('');
    toast.info('Digite o endereço correto no campo de busca');
    setTimeout(() => searchInputRef.current?.focus(), 150);
  };

  const handleWhatsAppChange = (value: string) => {
    const cleaned = value.replace(/[^0-9+\s()-]/g, '');
    setWhatsapp(cleaned);

    if (cleaned.replace(/\D/g, '').length > 0) {
      const clean = cleaned.replace(/\D/g, '');
      if (clean.length < 10) {
        setWhatsappError('Número incompleto. Digite DDD + número');
      } else if (clean.length > 13) {
        setWhatsappError('Número muito longo');
      } else {
        setWhatsappError('');
      }
    } else {
      setWhatsappError('');
    }
  };

  const handleCreate = async () => {
    if (!name || !storeSlug) {
      toast.error("Preencha os campos obrigatórios");
      return;
    }

    if (slugStatus === "checking" || slugStatus === "taken") {
      toast.error("Escolha um link disponível para a loja");
      return;
    }

    if (!imageFile) {
      toast.error("Adicione a logo da loja para continuar");
      return;
    }

    if (!selectedCategorySlug) {
      toast.error("Selecione uma categoria");
      return;
    }

    if (!addressNumber.trim()) {
      toast.error("Digite o número da localização");
      return;
    }

    if (!hasPicked) {
      toast.error("Marque a localização da loja no mapa");
      return;
    }

    // WhatsApp é opcional; se a pessoa preencheu, tem que ser um número válido
    const whatsappClean = whatsapp.replace(/\D/g, '');
    if (whatsappClean && (whatsappClean.length < 10 || whatsappClean.length > 13)) {
      toast.error("Digite um número de WhatsApp válido com DDD (ou deixe em branco)");
      return;
    }

    const parsedLinks = linksFromRows(linkRows);
    if (!parsedLinks.ok) {
      toast.error(parsedLinks.error);
      return;
    }

    const categoriaSelecionada = CATEGORIAS_LOJAS.find(c => c.slug === selectedCategorySlug);
    const categoryName = categoriaSelecionada?.nome || selectedCategorySlug;

    setLoading(true);

    const { data: userData } = await supabase.auth.getUser();
    if (!userData?.user) {
      toast.error("Você precisa estar logado");
      setLoading(false);
      return;
    }

    let logoPath: string | null = null;
    if (imageFile) {
      const fileExt = imageFile.name.split(".").pop();
      const fileName = `${Date.now()}.${fileExt}`;
      const { data, error } = await supabase.storage
        .from("store-logos")
        .upload(fileName, imageFile);
      if (error) {
        console.error(error);
      }
      if (data) logoPath = data.path;
    }

    let fullAddress = address;
    if (addressNumber && !address.includes(addressNumber)) {
      const firstCommaIndex = fullAddress.indexOf(',');
      if (firstCommaIndex !== -1) {
        fullAddress = fullAddress.slice(0, firstCommaIndex) +
          `, ${addressNumber}` +
          fullAddress.slice(firstCommaIndex);
      }
    }

    const slugCheck = await checkSlugAvailability(storeSlug, { skipProductCheck: true });
    if (!slugCheck.available) {
      toast.error(slugCheck.message || "Este link já está em uso.");
      setLoading(false);
      return;
    }

    const { error } = await supabase.rpc("create_store_with_access", {
      p_store: {
        name,
        storeSlug,
        description,
        logo_url: logoPath,
        address: fullAddress,
        store_lat: selectedPosition.lat,
        store_lng: selectedPosition.lng,
        address_number: addressNumber,
        address_complement: addressComplement || null,
        category: categoryName,
        whatsapp: whatsappClean || null,
      },
    });

    if (error) {
      toast.error(error.message);
      setLoading(false);
      return;
    }

    // v3: sem os dois interruptores do WhatsApp (não incentivamos): número preenchido aparece como link na página; pedidos só pelo iUser.
    // Os links da loja entram aqui. v2: grava explicitamente a escolha da pessoa nos interruptores.
    await supabase
      .from("stores")
      .update({ links: parsedLinks.links, whatsapp_orders_enabled: false, show_whatsapp: !!whatsappClean, store_model: storeModel, allow_scheduling: storeModel !== 'products' && agendaOn })
      .eq("storeSlug", storeSlug);

    setLoading(false);

    // ✅ REDIRECIONA PARA A NOVA ESTRUTURA /[storeSlug]
    window.location.href = `/${storeSlug}`;
  };

  const handleImageChange = async (file: File) => {
    try {
      const squareFile = await createSquareImage(await cropOnPick(file, 'logo'), 400);
      setImageFile(squareFile);
    } catch (err) {
      toast.error("Erro ao processar imagem");
    }
  };

  // ===== v3 =====
  const soft = v4 ? (claro4 ? '#f4f5f7' : '#161a20') : `${colors.border}30`;
    const field = "w-full h-12 rounded-2xl px-4 text-sm outline-none transition focus:ring-2";
    const fieldStyle = { background: soft, color: colors.textPrimary, ['--tw-ring-color' as any]: '#f97316' } as React.CSSProperties;
    const label = (text: string, hint?: string) => (
      <div className="mb-1.5">
        <p className="text-[14px] font-black" style={{ color: colors.textPrimary }}>{text}</p>
        {hint && <p className="text-[12px]" style={{ color: colors.textSecondary }}>{hint}</p>}
      </div>
    );
    const Switch = ({ on, set }: { on: boolean; set: (v: boolean) => void }) => (
      <button type="button" onClick={() => set(!on)} aria-pressed={on} className="relative w-12 h-7 rounded-full flex-shrink-0 transition-colors" style={{ background: on ? '#f97316' : `${colors.border}90` }}>
        <span className="absolute top-1 w-5 h-5 bg-white rounded-full shadow-sm transition-all" style={{ left: on ? 24 : 4 }} />
      </button>
    );
    const wppDigits = whatsapp.replace(/\D/g, '').length;
    const checklist = [
      { ok: !!name && !!storeSlug && slugStatus === 'available', text: 'Nome e link' },
      { ok: !!selectedCategorySlug, text: 'Categoria' },
      { ok: !!addressNumber, text: 'Localização' },
    ];
    return (
      <div className="w-full max-w-xl mx-auto px-4 pt-1 pb-6">
        {v4 ? (
          <div className="flex items-center gap-3 pt-2 pb-1">
            <button type="button" onClick={() => router.back()} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: soft, color: colors.textPrimary }}>
              <ArrowLeft size={20} />
            </button>
            <p className="text-[18px] font-black" style={{ color: colors.textPrimary }}>Criar loja</p>
          </div>
        ) : (
          <Header
            title="Criar loja"
            showBack
            onBack={() => router.back()}
            showSearch={false}
          />
        )}

        <div className="space-y-6">
          {/* logo */}
          <div className="flex flex-col items-center">
            <button type="button" onClick={() => fileInputRef.current?.click()} aria-label="Escolher a logo da loja"
              className="w-28 h-28 rounded-3xl overflow-hidden flex items-center justify-center transition active:scale-95" style={{ background: preview ? undefined : '#f9731620', border: preview ? 'none' : '2px dashed #f9731670' }}>
              {preview ? <img src={preview} className="w-full h-full object-cover" alt="" /> : <Camera size={30} style={{ color: '#f97316' }} />}
            </button>
            <p className="mt-2 text-[13px] font-black" style={{ color: colors.textPrimary }}>{preview ? 'Trocar logo' : 'Adicionar logo'} <span style={{ color: '#ef4444' }}>*</span></p>
            <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; if (file) handleImageChange(file); }} />
          </div>

          {/* modelo da loja */}
          <div>
            {label('Como é a sua loja?', 'Escolha o modelo: ele define o botão central da página. Dá para trocar depois.')}
            <StoreModelPicker value={storeModel} onChange={(m) => { modelTouchedRef.current = true; setStoreModel(m) }} colors={colors} />
            {STORE_MODELS.find((m) => m.id === storeModel)?.needsAgenda && (
              <div className="mt-3 flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-black" style={{ color: colors.textPrimary }}>Ativar a agenda de atendimentos</p>
                  <p className="text-[12px] leading-snug" style={{ color: colors.textSecondary }}>Os clientes agendam horários pela página. Você define os dias e horários depois.</p>
                </div>
                <Switch on={agendaOn} set={setAgendaOn} />
              </div>
            )}
          </div>

          {/* nome */}
          <div>
            {label('Nome da loja', 'Já sugerimos um nome com o seu @. Pode trocar.')}
            <input placeholder="Minha Super Loja" value={name} onChange={(e) => { nameTouchedRef.current = true; setName(e.target.value) }} className={field} style={fieldStyle} />
          </div>

          {/* link / username */}
          <div>
            {label('Link da loja (username)', 'O endereço da sua loja no iUser. Acompanha o nome, e você pode ajustar.')}
            <div className="flex items-center h-12 rounded-2xl overflow-hidden focus-within:ring-2" style={{ background: soft, ['--tw-ring-color' as any]: '#f97316' } as React.CSSProperties}>
              <span className="pl-4 pr-1 text-sm font-black" style={{ color: colors.textSecondary }}>@</span>
              <input placeholder="minha-loja" value={storeSlug} onChange={(e) => setStoreSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
                className="flex-1 min-w-0 h-full bg-transparent pr-4 text-sm outline-none" style={{ color: colors.textPrimary }} />
            </div>
            {storeSlug && (
              <p className="mt-1.5 text-[12px] font-bold flex items-center gap-1.5" style={{ color: slugStatus === 'available' ? '#16a34a' : slugStatus === 'taken' ? '#ef4444' : colors.textSecondary }}>
                {slugStatus === 'checking' && <>Verificando...</>}
                {slugStatus === 'available' && <><CheckCircle2 size={14} /> @{storeSlug} está disponível</>}
                {slugStatus === 'taken' && <><AlertCircle size={14} /> @{storeSlug} já está em uso. Escolha outro:</>}
              </p>
            )}
            {storeSlugSuggestions.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {storeSlugSuggestions.map((sug) => (
                  <button key={sug} type="button" onClick={() => { setStoreSlug(sug); setStoreSlugSuggestions([]); }} className="h-9 px-4 rounded-full text-[13px] font-black transition active:scale-95" style={{ background: '#f9731618', color: '#ea580c' }}>
                    @{sug}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* descrição: logo abaixo do link, para escrever */}
          <div>
            {label('Descrição', 'O que você vende? (opcional)')}
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Conte em poucas palavras o que a sua loja oferece"
              className="w-full min-h-[96px] rounded-2xl px-4 py-3 text-sm outline-none focus:ring-2" style={fieldStyle} />
          </div>

          {/* links: texto + endereço, aparecem embaixo da descrição */}
          <div>
            {label('Links (opcional)', 'Escreva o texto e o endereço. Eles aparecem embaixo da descrição, na página da loja.')}
            <LinkListInput rows={linkRows} onChange={setLinkRows} colors={colors} />
          </div>

          {/* categoria */}
          <div>
            {label('Categoria')}
            <div className="flex flex-wrap gap-2">
              {CATEGORIAS_LOJAS.map((cat) => {
                const Icon = cat.icone;
                const on = selectedCategorySlug === cat.slug;
                return (
                  <button key={cat.slug} type="button" onClick={() => { setSelectedCategorySlug(cat.slug); if (!modelTouchedRef.current) setStoreModel(suggestModelForCategory(cat.slug)) }} aria-pressed={on}
                    className="h-10 pl-3 pr-4 rounded-full flex items-center gap-1.5 text-[13px] font-black transition active:scale-95"
                    style={on ? { background: 'linear-gradient(135deg, #f97316, #dc2626)', color: '#fff' } : { background: soft, color: colors.textPrimary }}>
                    <Icon size={15} style={{ color: on ? '#fff' : cat.color }} />{cat.nome}
                  </button>
                );
              })}
            </div>
          </div>

          {/* whatsapp: só um campo opcional, sem interruptores */}
          <div>
            {label('WhatsApp (opcional)', 'Se preencher, o número aparece como link na página da loja.')}
            <div className="flex items-center h-12 rounded-2xl overflow-hidden focus-within:ring-2" style={{ background: soft, boxShadow: whatsappError ? '0 0 0 2px #ef4444' : undefined, ['--tw-ring-color' as any]: '#f97316' } as React.CSSProperties}>
              <span className="pl-4 pr-2 text-sm font-black" style={{ color: colors.textSecondary }}>+55</span>
              <input placeholder="(11) 99999-9999" value={whatsapp} onChange={(e) => handleWhatsAppChange(e.target.value)} maxLength={18} inputMode="tel"
                className="flex-1 min-w-0 h-full bg-transparent pr-4 text-sm outline-none" style={{ color: colors.textPrimary }} />
            </div>
            {whatsappError ? <p className="mt-1.5 text-[12px] font-bold" style={{ color: '#ef4444' }}>{whatsappError}</p>
              : wppDigits >= 10 ? <p className="mt-1.5 text-[12px] font-bold" style={{ color: '#16a34a' }}>Número válido ({wppDigits >= 11 ? 'celular' : 'telefone'})</p> : null}
          </div>

          {/* localização */}
          <div>
            {label('Localização da loja', 'Arraste o marcador ou mova o mapa até o lugar da loja.')}
            <div className="mt-3 flex items-start gap-2.5 px-4 py-3 rounded-2xl" style={{ background: soft }}>
              <MapPinned size={18} className="mt-0.5 flex-shrink-0" style={{ color: '#f97316' }} />
              <p className="text-[13px] font-bold leading-snug break-words" style={{ color: colors.textPrimary }}>
                {address ? address : 'Nenhum endereço escolhido ainda'}
              </p>
            </div>
            <button type="button" onClick={() => setShowLocationPicker(true)}
              className="mt-2 w-full h-11 rounded-full flex items-center justify-center gap-2 text-[13px] font-black text-white transition active:scale-95" style={{ background: 'linear-gradient(135deg, #f97316, #dc2626)' }}>
              <Search size={15} /> {address ? 'Trocar o endereço' : 'Escrever o endereço'}
            </button>
            {showLocationPicker && typeof document !== 'undefined' && createPortal(
              <LocationPicker
                subject="store"
                allowDriverSync={false}
                initialLocation={address && hasPicked ? { lat: selectedPosition.lat, lng: selectedPosition.lng, address, addressNumber, addressComplement } : null}
                onSave={(loc) => {
                  setSelectedPosition({ lat: loc.lat, lng: loc.lng })
                  setAddress(loc.address)
                  setAddressNumber(loc.addressNumber || '')
                  setAddressComplement(loc.addressComplement || '')
                  setHasPicked(true)
                  setLocationError('')
                  setShowLocationPicker(false)
                }}
                onClose={() => setShowLocationPicker(false)}
              />,
              document.body,
            )}
            {!resolvingAddress && address && (
              <div className="mt-3 space-y-3">
                <div>
                  {label('Número da casa ou apartamento')}
                  <input type="text" value={addressNumber} onChange={(e) => setAddressNumber(e.target.value)} placeholder="Ex: 2836" className={field} style={fieldStyle} />
                </div>
                <div>
                  {label('Complemento', 'Opcional')}
                  <input type="text" value={addressComplement} onChange={(e) => setAddressComplement(e.target.value)} placeholder="Ex: portão azul, ao lado da padaria" className={field} style={fieldStyle} />
                </div>
              </div>
            )}
            {locationError && <p className="mt-2 text-[12px] font-bold" style={{ color: '#ef4444' }}>{locationError}</p>}
          </div>
        </div>

        {showLocationConfirm && (
          <div className="fixed inset-0 z-[60] bg-black/50 flex items-end sm:items-center justify-center p-4">
            <div className="w-full max-w-sm rounded-3xl p-5 space-y-4" style={{ background: colors.background }}>
              <p className="text-base font-black" style={{ color: colors.textPrimary }}>Essa é a localização correta?</p>
              <p className="text-sm px-3 py-2.5 rounded-2xl" style={{ background: soft, color: colors.textPrimary }}>{pendingAddress}</p>
              <div className="flex gap-2">
                <button type="button" onClick={handleRejectLocation} className="flex-1 h-11 rounded-full text-[13px] font-black" style={{ background: soft, color: colors.textPrimary }}>Digitar de novo</button>
                <button type="button" onClick={handleConfirmLocation} className="flex-1 h-11 rounded-full text-[13px] font-black text-white" style={{ background: 'linear-gradient(135deg, #f97316, #dc2626)' }}>Sim, está correta</button>
              </div>
            </div>
          </div>
        )}

        {/* botão fixo embaixo, com o que ainda falta */}
        <div className="sticky z-20 -mx-4 px-4 pt-3 pb-3 mt-6" style={{ bottom: 'var(--staging-banner-h, 0px)', background: colors.background, borderTop: `1px solid ${colors.border}50` }}>
          {checklist.some((c) => !c.ok) && (
            <p className="text-center mb-2 text-[12px] font-bold truncate" style={{ color: colors.textSecondary }}>
              Falta: {checklist.filter((c) => !c.ok).map((c) => c.text).join(', ')}
            </p>
          )}
          <button onClick={handleCreate} disabled={loading} className="w-full h-12 rounded-full text-[14px] font-black text-white flex items-center justify-center gap-2 transition active:scale-[0.98] disabled:opacity-50" style={{ background: v4 ? '#f97316' : 'linear-gradient(135deg, #f97316, #dc2626)' }}>
            {loading ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : 'Criar loja'}
          </button>
        </div>
      </div>
    );
}