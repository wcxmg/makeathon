import React, { useState, useEffect, useRef } from 'react';
import { LocationId, LocationConfig, WorkoutStats, SavedWorkout } from './types';
import { VirtualRoadCanvas } from './components/VirtualRoadCanvas';
import { sfx } from './utils/audio';
import { 
  Play, 
  Pause, 
  RotateCcw, 
  Volume2, 
  VolumeX, 
  Sliders, 
  Sparkles,
  Compass,
  Award,
  Trash2,
  Calendar,
  Clock,
  Flame,
  Activity,
  History,
  CheckCircle,
  TrendingUp,
  Coins,
  Wifi,
  WifiOff,
  Database,
  RefreshCw
} from 'lucide-react';

const formatTime = (totalSeconds: number): string => {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
};

const LOCATIONS: Record<LocationId, LocationConfig> = {
  park: {
    id: 'park',
    nameKz: 'Жасыл Саябақ',
    nameEn: 'Green Park Sanctuary',
    skyColor: '#bae6fd',
    roadColor: '#334155',
    grassColor: '#15803d',
    bgElementColor: '#16a34a',
    sideElementCount: 15,
  },
  mountain: {
    id: 'mountain',
    nameKz: 'Заңғар Таулар',
    nameEn: 'Majestic Alpine Ridge',
    skyColor: '#fde047',
    roadColor: '#1c1917',
    grassColor: '#451a03',
    bgElementColor: '#5c2206',
    sideElementCount: 15,
  },
  city: {
    id: 'city',
    nameKz: 'Заманауи Қала',
    nameEn: 'Cyber Neon Metropolis',
    skyColor: '#1e1b4b',
    roadColor: '#090d1f',
    grassColor: '#0a0f1d',
    bgElementColor: '#1e1b4b',
    sideElementCount: 15,
  },
};

export default function App() {
  // General active workout modes
  const [currentLocation, setCurrentLocation] = useState<LocationId>('park');
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [autoSteer, setAutoSteer] = useState<boolean>(true);

  // ThingSpeak IoT State variables:
  const [useThingSpeak, setUseThingSpeak] = useState<boolean>(false);
  const [tsChannelId, setTsChannelId] = useState<string>('3393260');
  const [tsReadKey, setTsReadKey] = useState<string>('K5I87EWXTJUHTADO');
  const [tsWriteKey] = useState<string>('77ELXU9Z5LBAKZBP');
  const [tsInterval, setTsInterval] = useState<number>(3); // seconds
  const [tsSpeedMultiplier, setTsSpeedMultiplier] = useState<number>(0.1); // default to 0.1 because raw speed reads in graph go up to 800
  const [tsSyncMode, setTsSyncMode] = useState<'speed_only' | 'full'>('speed_only');
  const [tsConnectionStatus, setTsConnectionStatus] = useState<'disconnected' | 'connecting' | 'connected' | 'error'>('disconnected');
  const [tsErrorMessage, setTsErrorMessage] = useState<string>('');
  const [tsFeeds, setTsFeeds] = useState<any[]>([]);
  const [tsLastFetched, setTsLastFetched] = useState<string>('');
  const [tsIsManuallyChecking, setTsIsManuallyChecking] = useState<boolean>(false);
  
  // Sports Statistics & Analytic History:
  const [workoutHistory, setWorkoutHistory] = useState<SavedWorkout[]>(() => {
    try {
      const saved = localStorage.getItem('bike_workout_history');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  // Save changes to localStorage persistently
  useEffect(() => {
    try {
      localStorage.setItem('bike_workout_history', JSON.stringify(workoutHistory));
    } catch (e) {
      console.error('Error saving workout history:', e);
    }
  }, [workoutHistory]);

  const [lastCompletedWorkout, setLastCompletedWorkout] = useState<SavedWorkout | null>(null);
  const [showSuccessDialog, setShowSuccessDialog] = useState<boolean>(false);

  // Exercise Pedaling Mode:
  // - Auto Glide: simulations are powered by a virtual cadence target (great for real bikes or easy testing)
  // - Manual tap: physically use keyboard / A-D alternating taps to build momentum
  const [autoGlide, setAutoGlide] = useState<boolean>(true);
  const [targetCadenceSlider, setTargetCadenceSlider] = useState<number>(75); // Target RPM in Auto Glide mode
  const [manualMomentum, setManualMomentum] = useState<number>(0); // Current mechanical momentum in Manual mode

  // Main Stats state
  const [stats, setStats] = useState<WorkoutStats>({
    pedalRotations: 0,
    cadence: 0,
    calories: 0,
    time: 0,
    speed: 0,
    distance: 0,
    heartRate: 70,
    levelCoins: 0,
    totalCoins: 0,
    resistance: 4, // 1 to 10
    watts: 0,
  });

  // Track the continuous mechanical pedal phase angle for drawing rotating legs
  const [pedalPhase, setPedalPhase] = useState<number>(0);
  const pedalPhaseRef = useRef<number>(0);
  const lastCadenceRef = useRef<number>(0);
  
  // Track consecutive keyboard pedal alternate strikes ('a' then 'd') to require alternating
  const lastPedalKeyRef = useRef<'left' | 'right' | null>(null);

  // Initialize SFX Muting
  useEffect(() => {
    sfx.init();
    sfx.setMute(isMuted);
  }, [isMuted]);

  // Handle tactile keyboard manual pedaling inputs!
  // Pressing alternating fields or SPACE to pedal!
  useEffect(() => {
    const handlePedalPress = (e: KeyboardEvent) => {
      if (!isPlaying) return;

      let pedaled = false;
      if (e.key === ' ' || e.key.toLowerCase() === 'space') {
        pedaled = true;
        e.preventDefault();
      } else if (e.key.toLowerCase() === 'a' || e.key === 'ArrowLeft') {
        if (lastPedalKeyRef.current !== 'left') {
          pedaled = true;
          lastPedalKeyRef.current = 'left';
        }
      } else if (e.key.toLowerCase() === 'd' || e.key === 'ArrowRight') {
        if (lastPedalKeyRef.current !== 'right') {
          pedaled = true;
          lastPedalKeyRef.current = 'right';
        }
      }

      if (pedaled) {
        // Boost momentum on pedaling
        setManualMomentum(prev => Math.min(prev + 14, 110));
        sfx.playClick();
      }
    };

    window.addEventListener('keydown', handlePedalPress);
    return () => window.removeEventListener('keydown', handlePedalPress);
  }, [isPlaying]);

  // Decay manual momentum over time
  useEffect(() => {
    if (!isPlaying) return;
    const decayInterval = setInterval(() => {
      setManualMomentum(prev => {
        if (prev <= 0) return 0;
        // Natural decaying resistance based on difficulty
        const decayAmount = 4 + stats.resistance * 0.45;
        return Math.max(0, prev - decayAmount);
      });
    }, 150);

    return () => clearInterval(decayInterval);
  }, [isPlaying, stats.resistance]);

  // Main high-precision animation frame tick to update smooth pedal angle legs and wind drafting sfx
  useEffect(() => {
    let animId: number;
    let prevTime = performance.now();

    const frameTick = (nowTime: number) => {
      const deltaSec = (nowTime - prevTime) / 1000;
      prevTime = nowTime;

      if (isPlaying) {
        // Retrieve current live cadence matching selected mode
        let currentCadence = autoGlide ? targetCadenceSlider : Math.round(manualMomentum);
        if (useThingSpeak && tsFeeds.length > 0) {
          const latestFeed = tsFeeds[tsFeeds.length - 1];
          const rawSpeed = parseFloat(latestFeed.field1 || '0');
          currentCadence = Math.round(rawSpeed * tsSpeedMultiplier);
        }
        lastCadenceRef.current = currentCadence;

        // Advance visual physical pedal crank phase
        const phaseDelta = (currentCadence * 2 * Math.PI * deltaSec) / 60;
        const nextPhase = pedalPhaseRef.current + phaseDelta;
        
        // Trigger physical rotational tick indicators
        const oldWrap = Math.floor(pedalPhaseRef.current / (2 * Math.PI));
        const newWrap = Math.floor(nextPhase / (2 * Math.PI));
        
        if (newWrap > oldWrap && currentCadence > 10) {
          // One full circle Completed! Increment!
          setStats(prev => ({
            ...prev,
            pedalRotations: prev.pedalRotations + 1,
          }));
          sfx.playPedalTick();
        }

        pedalPhaseRef.current = nextPhase % (2 * Math.PI);
        setPedalPhase(pedalPhaseRef.current);

        // Update atmospheric audio drafting feedback
        const liveSpeed = currentCadence * (0.2 + (stats.resistance * 0.015));
        sfx.updateSpeedWind(isPlaying ? liveSpeed : 0);
      } else {
        sfx.updateSpeedWind(0);
      }

      animId = requestAnimationFrame(frameTick);
    };

    animId = requestAnimationFrame(frameTick);
    return () => cancelAnimationFrame(animId);
  }, [isPlaying, autoGlide, targetCadenceSlider, manualMomentum, stats.resistance, useThingSpeak, tsFeeds, tsSpeedMultiplier]);

  // Standard second-by-second physiological metrics update loop
  useEffect(() => {
    let workoutTimer: NodeJS.Timeout;
    
    if (isPlaying) {
      workoutTimer = setInterval(() => {
        setStats(prev => {
          // If in full TS IoT sync mode, we rely on API fetches to update stats, but we still increment session time here:
          if (useThingSpeak && tsSyncMode === 'full') {
            return {
              ...prev,
              time: prev.time + 1
            };
          }

          // Calculate live Cadence
          let liveCadence = autoGlide ? targetCadenceSlider : Math.round(manualMomentum);
          if (useThingSpeak && tsFeeds.length > 0) {
            const latestFeed = tsFeeds[tsFeeds.length - 1];
            const rawSpeed = parseFloat(latestFeed.field1 || '0');
            liveCadence = Math.round(rawSpeed * tsSpeedMultiplier);
          }
          
          if (liveCadence <= 0) {
            // Heart rate cools down slowly to resting pulse
            const coolHr = prev.heartRate > 72 ? prev.heartRate - 1 : 70;
            return {
              ...prev,
              cadence: 0,
              speed: 0,
              watts: 0,
              heartRate: coolHr,
              time: prev.time + 1,
            };
          }

          // Speed formula as proportional function of Cadence & resistance level
          const nextSpeed = liveCadence * (0.2 + (prev.resistance * 0.015)); // km/h
          
          // Distance (instantaneous distance added over 1 second = Speed / 3600 seconds)
          const addedDistance = nextSpeed / 3600; // km
          
          // Ergonometrical Watts formula = cad * res * factor
          const rawWatts = Math.round(liveCadence * (0.55 + prev.resistance * 0.25));

          // Active Calories burn rate per second based on Watt effort power
          const addedCalories = rawWatts * 0.0028;

          // Target Aerobic heart rate (reaches physical climax corresponding to workload)
          const targetHR = Math.round(72 + (liveCadence * 0.58) + (prev.resistance * 3.8));
          // LERP filter to heartRate for realism (pulses change slowly, not instantly)
          const smoothHR = Math.round(prev.heartRate + (targetHR - prev.heartRate) * 0.12);

          return {
            ...prev,
            cadence: liveCadence,
            speed: nextSpeed,
            distance: prev.distance + addedDistance,
            watts: rawWatts,
            calories: prev.calories + addedCalories,
            heartRate: Math.max(70, Math.min(smoothHR, 195)),
            time: prev.time + 1,
          };
        });
      }, 1000);
    }

    return () => clearInterval(workoutTimer);
  }, [isPlaying, autoGlide, targetCadenceSlider, manualMomentum, useThingSpeak, tsFeeds, tsSyncMode, tsSpeedMultiplier]);

  // Fetch ThingSpeak raw feeds periodically
  const fetchThingSpeakData = async () => {
    if (!tsChannelId || !tsReadKey) return;
    try {
      setTsConnectionStatus('connecting');
      const url = `https://api.thingspeak.com/channels/${tsChannelId}/feeds.json?api_key=${tsReadKey}&results=5`;
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`Байланысу қателігі: ${res.status} ${res.statusText}`);
      }
      const data = await res.json();
      if (data && data.feeds && data.feeds.length > 0) {
        setTsFeeds(data.feeds);
        setTsConnectionStatus('connected');
        setTsLastFetched(new Date().toLocaleTimeString('kk-KZ'));
        setTsErrorMessage('');
        
        // Process latest record
        const latest = data.feeds[data.feeds.length - 1];
        const rawSpeed = parseFloat(latest.field1) || 0;
        const rawDistance = parseFloat(latest.field2) || 0;
        const rawCalories = parseFloat(latest.field3) || 0;
        const rawPulses = parseFloat(latest.field4) || 0;
        
        const mappedCadence = Math.round(rawSpeed * tsSpeedMultiplier);
        
        // If full sync is selected, rewrite overall active stats with imported sensor readings
        if (tsSyncMode === 'full') {
          setStats(prev => ({
            ...prev,
            cadence: mappedCadence,
            speed: mappedCadence * (0.2 + (prev.resistance * 0.015)),
            distance: rawDistance > 0 ? rawDistance : prev.distance,
            calories: rawCalories > 0 ? rawCalories : prev.calories,
            heartRate: rawPulses > 0 && rawPulses < 220 ? Math.round(rawPulses) : prev.heartRate,
            watts: Math.round(mappedCadence * (0.55 + prev.resistance * 0.25))
          }));
        }
      } else {
        throw new Error('Арна бос немесе деректер жоқ.');
      }
    } catch (e: any) {
      console.error('ThingSpeak fetch Error:', e);
      setTsConnectionStatus('error');
      setTsErrorMessage(e.message || 'Байланысу мүмкін емес');
    }
  };

  // ThingSpeak Polling Scheduler
  useEffect(() => {
    let intervalId: NodeJS.Timeout | null = null;
    if (useThingSpeak && isPlaying) {
      // Fetch immediately
      fetchThingSpeakData();
      // Regular polling interval
      intervalId = setInterval(() => {
        fetchThingSpeakData();
      }, tsInterval * 1000);
    } else {
      setTsConnectionStatus('disconnected');
    }
    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, [useThingSpeak, tsChannelId, tsReadKey, isPlaying, tsInterval, tsSpeedMultiplier, tsSyncMode]);

  // Switch Locations Sequence IMMEDIATELY (no delay countdown screen overlay!)
  const triggerLocationTransitionImmediate = () => {
    sfx.playLevelUpSound();

    setCurrentLocation(prevLoc => {
      if (prevLoc === 'park') return 'mountain';
      if (prevLoc === 'mountain') return 'city';
      return 'park';
    });
  };

  // Handle Coin Collection callback
  const handleCoinCollected = () => {
    setStats(prev => {
      const nextLevelCoins = prev.levelCoins + 1;
      const nextTotalCoins = prev.totalCoins + 1;

      // Trigger location shift immediately once 10 coins are achieved!
      if (nextLevelCoins >= 10) {
        setTimeout(() => {
          triggerLocationTransitionImmediate();
        }, 10);
      }

      return {
        ...prev,
        levelCoins: nextLevelCoins >= 10 ? 0 : nextLevelCoins,
        totalCoins: nextTotalCoins,
      };
    });
  };

  // STOP command handler: Stop play, save results to statistics database, show popup metrics
  const handleStopWorkout = () => {
    sfx.playClick();
    
    if (stats.time < 1 && stats.totalCoins === 0 && stats.pedalRotations === 0) {
      alert("Жаттығу нәтижесі тым аз! Статистикаға жіберу үшін педаль тебіңіз.");
      return;
    }

    // Stop current cycling simulation
    setIsPlaying(false);

    // Save current active stats to the history state
    const newRecord: SavedWorkout = {
      id: Math.random().toString(36).substring(2, 9),
      date: new Date().toLocaleString('kk-KZ', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      }),
      time: stats.time,
      calories: parseFloat(stats.calories.toFixed(1)),
      distance: parseFloat(stats.distance.toFixed(2)),
      pedalRotations: stats.pedalRotations,
      totalCoins: stats.totalCoins,
      watts: stats.watts || Math.round(stats.pedalRotations * (stats.resistance * 0.12)),
      resistance: stats.resistance,
      locationName: LOCATIONS[currentLocation].nameKz
    };

    setWorkoutHistory(prev => [newRecord, ...prev]);
    setLastCompletedWorkout(newRecord);
    setShowSuccessDialog(true);

    // Re-initialize active cycling metrics while keeping selected difficulty
    setStats({
      pedalRotations: 0,
      cadence: 0,
      calories: 0,
      time: 0,
      speed: 0,
      distance: 0,
      heartRate: 70,
      levelCoins: 0,
      totalCoins: 0,
      resistance: stats.resistance,
      watts: 0,
    });
    setManualMomentum(0);
    setPedalPhase(0);
  };

  // Delete a saved workout record from history
  const handleDeleteSavedWorkout = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    sfx.playClick();
    if (window.confirm("Осы жаттығу нәтижесін статистикадан өшіруді қалайсыз ба?")) {
      setWorkoutHistory(prev => prev.filter(w => w.id !== id));
      if (lastCompletedWorkout?.id === id) {
        setLastCompletedWorkout(null);
      }
    }
  };

  // Clear all sports history records
  const handleClearAllHistory = () => {
    sfx.playClick();
    if (window.confirm("Барлық жаттығулар статистикасын толық өшіргіңіз келе ме?")) {
      setWorkoutHistory([]);
      setLastCompletedWorkout(null);
    }
  };

  // Restores simulation to absolute blank starting point
  const handleResetWorkout = () => {
    sfx.playClick();
    if (window.confirm("Жаттығу нәтижесін толық нөлге түсіргіңіз келе ме?")) {
      setStats({
        pedalRotations: 0,
        cadence: 0,
        calories: 0,
        time: 0,
        speed: 0,
        distance: 0,
        heartRate: 70,
        levelCoins: 0,
        totalCoins: 0,
        resistance: stats.resistance || 4,
        watts: 0,
      });
      setManualMomentum(0);
      setPedalPhase(0);
      setCurrentLocation('park');
      setIsPlaying(true);
    }
  };

  const overallDistance = workoutHistory.reduce((sum, w) => sum + w.distance, 0);
  const overallCalories = workoutHistory.reduce((sum, w) => sum + w.calories, 0);
  const overallTime = workoutHistory.reduce((sum, w) => sum + w.time, 0);
  const overallCoins = workoutHistory.reduce((sum, w) => sum + w.totalCoins, 0);

  return (
    <div className="w-full h-screen bg-slate-950 text-slate-100 flex flex-col font-sans select-none overflow-y-auto antialiased">
      
      {/* 1. APP TOP STATUS ROW HEADER (Virtual Cycle Dashboard) */}
      <header className="h-14 px-6 bg-slate-950 border-b border-slate-900 flex items-center justify-between z-10 shrink-0">
        
        {/* BRAND TITLE LOGO */}
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-emerald-500 rounded-lg flex items-center justify-center border border-emerald-400/40 shadow-[0_0_12px_rgba(16,185,129,0.3)]">
            <Compass className="w-4.5 h-4.5 text-slate-950 animate-spin" style={{ animationDuration: '8s' }} />
          </div>
          <div>
            <span className="text-[9px] font-mono tracking-widest text-[#10b981] font-bold block leading-none">VIRTUAL RIDE</span>
            <h1 className="text-xs font-black text-white font-sans uppercase tracking-tight">ҚАЗАҚША ВЕЛОТРЕНАЖЕР СИМУЛЯТОРЫ</h1>
          </div>
        </div>

        {/* STATS OVERVIEW HEADER OVERLAYS */}
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-1.5 text-xs text-slate-400 font-mono">
            <span className="text-[10px] text-slate-500">ЖЫЛДАМДЫҚ:</span>
            <span className="text-white font-bold">{stats.speed.toFixed(1)} км/сағ</span>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-slate-400 font-mono">
            <span className="text-[10px] text-slate-500">ҚАРҚЫН:</span>
            <span className="text-white font-bold">{stats.cadence} RPM</span>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-slate-400 font-mono">
            <span className="text-[10px] text-slate-500">ҚУАТ:</span>
            <span className="text-white font-bold">{stats.watts} Вт</span>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-slate-400 font-mono">
            <span className="text-[10px] text-slate-500">ҚАШЫҚТЫҚ:</span>
            <span className="text-white font-bold">{stats.distance.toFixed(2)} км</span>
          </div>
        </div>

        {/* CONTROLS RIGHT SIDE BUTTONS */}
        <div className="flex items-center gap-3">
          
          {/* Sounds toggle */}
          <button
            onClick={() => {
              sfx.playClick();
              setIsMuted(!isMuted);
            }}
            className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-all ${
              !isMuted 
                ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-400' 
                : 'bg-slate-900 border-slate-800 text-slate-500 hover:text-slate-300'
            }`}
            title={isMuted ? "Дыбысты қосу" : "Дыбысты өшіру"}
            id="audio_mute_binary_button"
          >
            {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* 2. MAIN ACTIVE IMMERSIVE SIMULATOR WORKSPACE */}
      <main className="flex-1 w-full flex flex-col bg-slate-950">
        
        {/* UPPER PART: HIGHWAY STAGE & HORIZON */}
        <section className="w-full h-[62vh] min-h-[440px] flex flex-col bg-slate-900 relative shrink-0">

          {/* ACTIVE SIMULATOR CANVAS VIEW */}
          <div className="flex-1 w-full relative">
            <VirtualRoadCanvas
              locationId={currentLocation}
              speed={stats.speed}
              cadence={stats.cadence}
              autoSteer={autoSteer}
              onCoinCollected={handleCoinCollected}
              pedalPhase={pedalPhase}
            />

            {/* Simulated HUD floating overlays matching the hand-drawn sketch */}
            {/* LEFT HUD OVERLAYS */}
            <div className="absolute top-6 left-6 flex flex-col gap-6 pointer-events-none z-20">
              {/* Box 1: УАҚЫТ (Time) - Top Left as requested */}
              <div 
                className="bg-slate-950/90 border-[3px] border-emerald-500/80 p-5 rounded-xl shadow-[0_8px_30px_rgb(0,0,0,0.65)] min-w-[210px] pointer-events-auto transition-transform hover:scale-105 duration-150" 
                id="hud-box-time"
              >
                <div className="text-[11px] font-mono text-slate-400 uppercase tracking-widest font-black mb-1">УАҚЫТ (TIME)</div>
                <div className="text-3xl font-mono font-extrabold text-[#10b981] tracking-widest">
                  {formatTime(stats.time)}
                </div>
                <div className="text-[10px] text-slate-500 font-mono mt-1">минут : секунд</div>
              </div>

              {/* Box 2: КАЛОРИЯ (Calories) - Bottom Left as requested */}
              <div 
                className="bg-slate-950/90 border-[3px] border-rose-500/80 p-5 rounded-xl shadow-[0_8px_30px_rgb(0,0,0,0.65)] min-w-[210px] pointer-events-auto transition-transform hover:scale-105 duration-150" 
                id="hud-box-calories"
              >
                <div className="text-[11px] font-mono text-slate-400 uppercase tracking-widest font-black mb-1">КАЛОРИЯ (CALORIES)</div>
                <div className="text-3xl font-mono font-extrabold text-rose-400">
                  {stats.calories.toFixed(1)} <span className="text-sm font-sans text-slate-400">ккал</span>
                </div>
                <div className="text-[10px] text-slate-500 font-mono mt-1">энергия шығыны</div>
              </div>
            </div>

            {/* RIGHT HUD OVERLAYS */}
            <div className="absolute top-6 right-6 flex flex-col gap-6 pointer-events-none z-20">
              {/* Box 3: ПЕДАЛЬ САНЫ (Pedal Rotations) - Top Right as requested */}
              <div 
                className="bg-slate-950/90 border-[3px] border-cyan-500/80 p-5 rounded-xl shadow-[0_8px_30px_rgb(0,0,0,0.65)] min-w-[210px] text-right pointer-events-auto transition-transform hover:scale-105 duration-150" 
                id="hud-box-pedals"
              >
                <div className="text-[11px] font-mono text-slate-400 uppercase tracking-widest font-black mb-1">ПЕДАЛЬ САНЫ</div>
                <div className="text-3xl font-mono font-extrabold text-cyan-400">
                  {stats.pedalRotations} <span className="text-sm font-sans text-slate-400">рет</span>
                </div>
                <div className="text-[10px] text-slate-500 font-mono mt-1">дөңгелектің айналуы</div>
              </div>

              {/* Box 4: КОЙН (Coin progress counter to change maps) - Bottom Right as requested */}
              <div 
                className="bg-slate-950/90 border-[3px] border-amber-500/80 p-5 rounded-xl shadow-[0_8px_30px_rgb(0,0,0,0.65)] min-w-[210px] text-right pointer-events-auto transition-transform hover:scale-105 duration-150" 
                id="hud-box-coins"
              >
                <div className="text-[11px] font-mono text-slate-400 uppercase tracking-widest font-black mb-1">КОЙН (COINS)</div>
                <div className="text-3xl font-mono font-extrabold text-amber-400">
                  {stats.levelCoins} <span className="text-slate-500 font-normal">/ 10</span>
                </div>
                <div className="text-[10px] text-slate-500 font-mono mt-1">ортақ қойма: {stats.totalCoins}</div>
              </div>
            </div>

            {/* BEAUTIFUL LOCATION OVERLAY CONTROLLER BAR */}
            <div className="absolute top-4 left-1/2 -translate-x-1/2 bg-slate-950/95 border border-slate-800 py-1.5 px-3.5 rounded-full flex items-center gap-2.5 shadow-xl z-20 pointer-events-auto">
              <span className="text-[9px] font-mono font-black text-slate-500 uppercase">МАРШРУТ:</span>
              <button
                onClick={() => { sfx.playClick(); setCurrentLocation('park'); }}
                className={`text-[11px] px-3 py-1 font-sans rounded-full font-bold transition-all ${
                  currentLocation === 'park' ? 'bg-emerald-500 text-slate-950 shadow-md font-extrabold' : 'text-slate-400 hover:text-white'
                }`}
              >
                Саябақ
              </button>
              <button
                onClick={() => { sfx.playClick(); setCurrentLocation('mountain'); }}
                className={`text-[11px] px-3 py-1 font-sans rounded-full font-bold transition-all ${
                  currentLocation === 'mountain' ? 'bg-amber-500 text-slate-950 shadow-md font-extrabold' : 'text-slate-400 hover:text-white'
                }`}
              >
                Таулар
              </button>
              <button
                onClick={() => { sfx.playClick(); setCurrentLocation('city'); }}
                className={`text-[11px] px-3 py-1 font-sans rounded-full font-bold transition-all ${
                  currentLocation === 'city' ? 'bg-cyan-500 text-slate-950 shadow-md font-extrabold' : 'text-slate-400 hover:text-white'
                }`}
              >
                Қала
              </button>
            </div>
          </div>

          {/* 3. FOOTER CONTROL COCKPIT DOCK (CLEAN AND FLAT) */}
          <footer className="bg-slate-950 border-t border-slate-900 p-5 flex flex-col md:flex-row gap-5 items-center justify-between z-10 shrink-0">
            
            {/* PLAYSTATE BUTTONS */}
            <div className="flex items-center gap-3">
              <button
                onClick={() => {
                  sfx.playClick();
                  setIsPlaying(!isPlaying);
                }}
                className={`flex items-center gap-2 font-black px-5 py-2.5 rounded-xl text-xs transition-all border ${
                  isPlaying 
                    ? 'bg-amber-500 border-amber-400 text-slate-950 hover:bg-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.2)]' 
                    : 'bg-emerald-500 border-emerald-400 text-slate-950 hover:bg-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.2)]'
                }`}
                id="simulator_main_play_btn"
              >
                {isPlaying ? (
                  <>
                    <Pause className="w-3.5 h-3.5 text-slate-950 fill-slate-950" />
                    <span>ЖАТТЫҒУДЫ ТОҚТАТУ (PAUSE)</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 text-slate-950 fill-slate-950" />
                    <span>ЖАТТЫҒУДЫ ЖАЛҒАСТЫРУ</span>
                  </>
                )}
              </button>

              <button
                onClick={handleStopWorkout}
                className="flex items-center gap-1.5 font-bold px-4 py-2.5 bg-rose-600 hover:bg-rose-500 border border-rose-500 text-white rounded-xl text-xs transition-all shadow-[0_0_12px_rgba(244,63,94,0.35)] cursor-pointer"
                title="Жаттығуды аяқтау және статистикаға сақтау"
                id="simulator_stop_btn"
              >
                <span className="w-2 h-2 bg-white rounded-sm animate-pulse"></span>
                <span>СТОП (АЯҚТАУ)</span>
              </button>

              <button
                onClick={handleResetWorkout}
                className="p-2.5 bg-slate-900 border border-slate-800 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-all"
                title="Басынан бастау"
                id="simulator_reset_btn"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* PEDAL INTERACTION CONTROLS - VERY Tactile! */}
            <div className="flex-1 max-w-xl w-full flex flex-col gap-1.5 border-l border-r border-slate-900 px-6">
              
              {/* Switching Input Pedaling Modes */}
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                <span className="flex items-center gap-1.5">
                  <Sliders className="w-3 h-3 text-emerald-400" />
                  ПЕДАЛЬ ТЕБУ СТИЛІ:
                </span>
                <span className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      sfx.playClick();
                      setAutoGlide(true);
                    }}
                    className={`px-2 py-0.5 rounded transition ${
                      autoGlide ? 'text-emerald-400 bg-emerald-500/10 font-bold' : 'text-slate-500'
                    }`}
                    id="pedal_mode_auto_slider_trigger"
                  >
                    Авто-жетек (Сынама)
                  </button>
                  <span>/</span>
                  <button
                    onClick={() => {
                      sfx.playClick();
                      setAutoGlide(false);
                      setManualMomentum(0);
                    }}
                    className={`px-2 py-0.5 rounded transition ${
                      !autoGlide ? 'text-indigo-400 bg-indigo-500/10 font-bold' : 'text-slate-500'
                    }`}
                    id="pedal_mode_manual_trigger"
                  >
                    Пернетақтамен айдау
                  </button>
                </span>
              </div>

              {autoGlide ? (
                // Auto Glide CADENCE Target slider (helps actual static bike riders match their RPM)
                <div className="flex items-center gap-4 bg-slate-900/50 border border-slate-900 px-4 py-2 rounded-xl">
                  <div className="text-[10px] font-mono whitespace-nowrap text-slate-400">
                    ҚАРҚЫН (RPM): <strong className="text-white text-xs">{targetCadenceSlider}</strong>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="120"
                    step="5"
                    value={targetCadenceSlider}
                    onChange={(e) => setTargetCadenceSlider(Number(e.target.value))}
                    className="flex-1 h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                    id="cadence_range_fader"
                  />
                  <span className="text-[10px] font-mono text-[#10b981] font-bold">120 RPM max</span>
                </div>
              ) : (
                // Manual interactive virtual pedal keys for clickers!
                <div className="flex gap-3 justify-center">
                  <button
                    onMouseDown={() => {
                      if (lastPedalKeyRef.current !== 'left') {
                        setManualMomentum(prev => Math.min(prev + 18, 110));
                        lastPedalKeyRef.current = 'left';
                        sfx.playClick();
                      }
                    }}
                    className={`flex-1 py-1.5 text-xs font-bold tracking-wider rounded-lg border font-mono transition duration-150 ${
                      lastPedalKeyRef.current !== 'left'
                        ? 'bg-indigo-600 border-indigo-500 text-white shadow-lg active:scale-95'
                        : 'bg-slate-900 border-slate-800 text-slate-500 cursor-not-allowed'
                    }`}
                    id="pedal_clicker_left_pad"
                  >
                    ◀ СОЛ ПЕДАЛЬ (A / ←)
                  </button>
                  <button
                    onMouseDown={() => {
                      if (lastPedalKeyRef.current !== 'right') {
                        setManualMomentum(prev => Math.min(prev + 18, 110));
                        lastPedalKeyRef.current = 'right';
                        sfx.playClick();
                      }
                    }}
                    className={`flex-1 py-1.5 text-xs font-bold tracking-wider rounded-lg border font-mono transition duration-150 ${
                      lastPedalKeyRef.current !== 'right'
                        ? 'bg-indigo-600 border-indigo-500 text-white shadow-lg active:scale-95'
                        : 'bg-slate-900 border-slate-800 text-slate-500 cursor-not-allowed'
                    }`}
                    id="pedal_clicker_right_pad"
                  >
                    ОҢ ПЕДАЛЬ (D / →) ▶
                  </button>
                </div>
              )}
            </div>

            {/* RESISTANCE LEVEL ADJUSTER */}
            <div className="flex items-center gap-4">
              <div className="text-right">
                <span className="text-[10px] block font-mono text-slate-500 leading-none mb-1">ЖАТТЫҒУ ЖҮКТЕМЕСІ</span>
                <span className="text-[9px] text-slate-400 font-mono">RESISTANCE</span>
              </div>
              
              <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-800 px-3 py-1 rounded-xl">
                <button
                  onClick={() => {
                    sfx.playClick();
                    setStats(prev => ({ ...prev, resistance: Math.max(1, prev.resistance - 1) }));
                  }}
                  className="w-6.5 h-6.5 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded flex items-center justify-center font-mono text-xs border border-slate-700"
                  id="res_minus_btn"
                >
                  -
                </button>
                <div className="w-8 text-center">
                  <span className="text-base font-black text-amber-400 font-sans block leading-none">
                    {stats.resistance}
                  </span>
                  <span className="text-[8px] text-slate-500 font-mono block">деңгей</span>
                </div>
                <button
                  onClick={() => {
                    sfx.playClick();
                    setStats(prev => ({ ...prev, resistance: Math.min(10, prev.resistance + 1) }));
                  }}
                  className="w-6.5 h-6.5 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded flex items-center justify-center font-mono text-xs border border-slate-700"
                  id="res_plus_btn"
                >
                  +
                </button>
              </div>
            </div>

          </footer>

        </section>

        {/* 3.5 IoT THINGSPEAK REAL-TIME SENSOR CONTROL BOARD (Жаңа IoT сенсорлар интеграциясы бөлімі) */}
        <section className="w-full bg-slate-950 border-t border-slate-900 p-6 flex flex-col gap-6" id="thingspeak-iot-board">
          <div className="flex flex-col md:flex-row md:items-center justify-between border-b border-slate-900 pb-4 gap-4">
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-emerald-500/10 border border-emerald-500/20 rounded-lg text-emerald-400">
                <Database className="w-5 h-5 shadow-[0_0_10px_rgba(16,185,129,0.2)] animate-pulse" />
              </div>
              <div>
                <h3 className="font-extrabold text-sm tracking-wider uppercase text-slate-100 font-sans">
                  ThingSpeak IoT Велотренажер Интеграциясы Бөлімі
                </h3>
                <p className="text-[10px] text-slate-500 font-mono mt-0.5 uppercase">
                  Арна ID: {tsChannelId} • Картадағы Велосипедті физикалық сенсорлармен қозғалту
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {/* Toggle Button for ThingSpeak IoT */}
              <div className="flex items-center gap-2 bg-slate-900/60 border border-slate-800/80 px-3.5 py-1.5 rounded-xl">
                <span className="text-[10px] font-mono text-slate-400 font-bold uppercase">IoT ЖЕЛІСІН ҚОСУ:</span>
                <button
                  onClick={() => {
                    sfx.playClick();
                    setUseThingSpeak(!useThingSpeak);
                  }}
                  className={`px-3 py-1 rounded-lg text-xs font-black uppercase transition-all duration-150 cursor-pointer ${
                    useThingSpeak 
                      ? 'bg-emerald-500 text-slate-950 shadow-[0_0_12px_rgba(16,185,129,0.25)]' 
                      : 'bg-slate-800 text-slate-400 border border-slate-700/50 hover:bg-slate-700 hover:text-white'
                  }`}
                  id="thingspeak-toggle"
                >
                  {useThingSpeak ? 'Қосулы (ON)' : 'Өшірулі (OFF)'}
                </button>
              </div>
              
              {/* Status indicator lamp */}
              <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-mono text-[10px] uppercase font-bold transition-all ${
                tsConnectionStatus === 'connected'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                  : tsConnectionStatus === 'connecting'
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-400 animate-pulse'
                  : tsConnectionStatus === 'error'
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                  : 'bg-slate-900 border-slate-800 text-slate-500'
              }`}>
                <span className={`w-2 h-2 rounded-full ${
                  tsConnectionStatus === 'connected' ? 'bg-emerald-400 animate-ping' :
                  tsConnectionStatus === 'connecting' ? 'bg-amber-400' :
                  tsConnectionStatus === 'error' ? 'bg-rose-400 animate-pulse' :
                  'bg-slate-600'
                }`}></span>
                <span>
                  {tsConnectionStatus === 'connected' && 'Байланыс Сәтті'}
                  {tsConnectionStatus === 'connecting' && 'Жүктелуде...'}
                  {tsConnectionStatus === 'error' && 'Қате орын алды'}
                  {tsConnectionStatus === 'disconnected' && 'Күту режимі'}
                </span>
              </div>
            </div>
          </div>

          {/* Dynamic Panels */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* SEC 1: SETTINGS & TUNING (4-cols width) */}
            <div className="lg:col-span-4 bg-slate-900/25 border border-slate-900/60 rounded-xl p-5 space-y-4">
              <h4 className="text-[10px] text-slate-400 uppercase tracking-widest font-mono font-black border-b border-slate-900 pb-2">
                ⚙️ IoT Параметрлерін теңшеу (Setup)
              </h4>

              {/* Inputs: Channel ID */}
              <div className="space-y-1.5">
                <label className="text-[10px] text-slate-500 font-mono uppercase block">Арна ID (Channel ID):</label>
                <input
                  type="text"
                  value={tsChannelId}
                  onChange={(e) => setTsChannelId(e.target.value)}
                  placeholder="3393260"
                  className="w-full bg-slate-950 border border-slate-900 text-slate-100 font-mono text-xs p-2 rounded-lg focus:border-emerald-500 focus:outline-none"
                  id="ts-channel-input"
                />
              </div>

              {/* Read API Key */}
              <div className="space-y-1.5">
                <label className="text-[10px] text-slate-500 font-mono uppercase block">Оқу API Кілт (Read API Key):</label>
                <input
                  type="text"
                  value={tsReadKey}
                  onChange={(e) => setTsReadKey(e.target.value)}
                  placeholder="K5I87EWXTJUHTADO"
                  className="w-full bg-slate-950 border border-slate-900 text-slate-100 font-mono text-xs p-2 rounded-lg focus:border-emerald-500 focus:outline-none"
                  id="ts-read-key-input"
                />
              </div>

              {/* Toggle Modes: Speed Only vs Full Sync */}
              <div className="space-y-1.5">
                <label className="text-[10px] text-slate-500 font-mono uppercase block">Синхрондау тәсілі (Sync Mode):</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => { sfx.playClick(); setTsSyncMode('speed_only'); }}
                    className={`py-1.5 px-2 rounded-lg text-[10px] uppercase font-bold font-mono border transition-all cursor-pointer ${
                      tsSyncMode === 'speed_only'
                        ? 'bg-emerald-500/10 border-emerald-400 text-emerald-400 font-extrabold'
                        : 'bg-slate-950 border-slate-900 text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    Тек Жылдамдық {tsSyncMode === 'speed_only' ? '✓' : ''}
                  </button>
                  <button
                    onClick={() => { sfx.playClick(); setTsSyncMode('full'); }}
                    className={`py-1.5 px-2 rounded-lg text-[10px] uppercase font-bold font-mono border transition-all cursor-pointer ${
                      tsSyncMode === 'full'
                        ? 'bg-cyan-500/10 border-cyan-400 text-cyan-400 font-extrabold'
                        : 'bg-slate-950 border-slate-900 text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    Толық Синхронды {tsSyncMode === 'full' ? '✓' : ''}
                  </button>
                </div>
              </div>

              {/* Multiplier Slider */}
              <div className="space-y-1.5">
                <div className="flex justify-between items-center text-[10px] font-mono text-slate-500">
                  <span>ЖЫЛДАМДЫҚ КОЭФФИЦИЕНТІ:</span>
                  <span className="text-emerald-400 font-bold">{tsSpeedMultiplier.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min="0.01"
                  max="1.50"
                  step="0.05"
                  value={tsSpeedMultiplier}
                  onChange={(e) => setTsSpeedMultiplier(Number(e.target.value))}
                  className="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                  id="ts-multiplier-range"
                />
                <span className="text-[9px] text-slate-500 font-mono block leading-normal pt-1">
                  * Егер ThingSpeak арнаңыздағы Speed (field1) мәндері (мысалы 500) тым жылдам болса, осы коэффициентті азайтыңыз (мысалы 0.1x қою арқылы ~50 RPM айналуды аласыз).
                </span>
              </div>

              {/* Poll delay options & Manual refresh */}
              <div className="flex items-center justify-between gap-4 pt-3 border-t border-slate-900">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-slate-500 font-mono">ЖИІЛІК (POLL):</span>
                  <select
                    value={tsInterval}
                    onChange={(e) => setTsInterval(Number(e.target.value))}
                    className="bg-slate-950 border border-slate-900 text-slate-300 font-mono text-[10px] p-1 rounded focus:outline-none"
                  >
                    <option value={2}>2 сек</option>
                    <option value={3}>3 сек</option>
                    <option value={5}>5 сек</option>
                    <option value={10}>10 сек</option>
                  </select>
                </div>

                <button
                  onClick={async () => {
                    sfx.playClick();
                    setTsIsManuallyChecking(true);
                    await fetchThingSpeakData();
                    setTimeout(() => setTsIsManuallyChecking(false), 500);
                  }}
                  disabled={tsIsManuallyChecking}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 rounded-lg text-[10px] uppercase font-mono font-bold transition disabled:opacity-50 cursor-pointer"
                  id="ts-force-sync"
                >
                  <RefreshCw className={`w-3 h-3 ${tsIsManuallyChecking ? 'animate-spin' : ''}`} />
                  <span>Жаңарту (Sync)</span>
                </button>
              </div>
            </div>

            {/* SEC 2: LIVE TELEMETRY DASH CARDS (8-cols width) */}
            <div className="lg:col-span-8 flex flex-col gap-4">
              
              {/* Live Indicator Alert if disconnect */}
              {!useThingSpeak ? (
                <div className="flex-1 border border-dashed border-slate-900/80 rounded-xl p-8 flex flex-col items-center justify-center text-center text-slate-500 bg-slate-900/10 min-h-[280px]">
                  <WifiOff className="w-10 h-10 text-slate-600 mb-2 animate-pulse" />
                  <p className="text-xs text-slate-300 font-sans font-bold">IoT Синхрондау белсенді емес</p>
                  <p className="text-[10px] text-slate-500 font-mono max-w-sm mt-1 leading-relaxed">
                    ThingSpeak арнасына физикалық велотренажерді тіркеп, сенсорлардың тікелей дерек пакеттерімен велосипедті қозғалту үшін жоғарыдағы «IoT ЖЕЛІСІН ҚОСУ» батырмасын басыңыз!
                  </p>
                </div>
              ) : (
                <>
                  {/* 4 Telemetry boxes */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    
                    {/* SPEED mapping display */}
                    <div className="bg-slate-900/40 border border-slate-900 p-4 rounded-xl flex flex-col justify-between">
                      <div>
                        <span className="text-[9px] text-[#10b981] font-mono font-black uppercase tracking-widest block leading-3">ЖЫЛДАМДЫҚ</span>
                        <span className="text-[8px] text-slate-500 font-mono font-bold block mt-0.5">FIELD 1 (SPEED)</span>
                      </div>
                      <div className="mt-3">
                        <span className="text-2xl font-mono font-black text-white">
                          {tsFeeds.length > 0 ? parseFloat(tsFeeds[tsFeeds.length - 1].field1 || '0').toFixed(1) : '------'}
                        </span>
                        <span className="text-[10px] text-slate-500 font-mono ml-1">ед</span>
                      </div>
                      <div className="mt-1.5 pt-1.5 border-t border-slate-900/60 flex justify-between items-center text-[9px] text-slate-500 font-mono">
                        <span>Сәйкестік:</span>
                        <span className="font-bold text-[#10b981]">
                          ~ {tsFeeds.length > 0 ? Math.round(parseFloat(tsFeeds[tsFeeds.length - 1].field1 || '0') * tsSpeedMultiplier) : 0} RPM
                        </span>
                      </div>
                    </div>

                    {/* DISTANCE mapping display */}
                    <div className="bg-slate-900/40 border border-slate-900 p-4 rounded-xl flex flex-col justify-between">
                      <div>
                        <span className="text-[9px] text-emerald-400 font-mono font-black uppercase tracking-widest block leading-3">ҚАШЫҚТЫҚ</span>
                        <span className="text-[8px] text-slate-500 font-mono font-bold block mt-0.5">FIELD 2 (DIST)</span>
                      </div>
                      <div className="mt-3">
                        <span className="text-2xl font-mono font-black text-white">
                          {tsFeeds.length > 0 ? parseFloat(tsFeeds[tsFeeds.length - 1].field2 || '0').toFixed(2) : '------'}
                        </span>
                        <span className="text-[10px] text-slate-500 font-mono ml-1">км</span>
                      </div>
                      <div className="mt-1.5 pt-1.5 border-t border-slate-900/60 flex justify-between items-center text-[9px] text-slate-500 font-mono">
                        <span>Ортақтасу:</span>
                        <span className="font-bold text-slate-400">
                          {tsSyncMode === 'full' ? 'Қосулы (Full)' : 'Өшірулі'}
                        </span>
                      </div>
                    </div>

                    {/* CALORIES mapping display */}
                    <div className="bg-slate-900/40 border border-slate-900 p-4 rounded-xl flex flex-col justify-between">
                      <div>
                        <span className="text-[9px] text-rose-400 font-mono font-black uppercase tracking-widest block leading-3">КАЛОРИЯ</span>
                        <span className="text-[8px] text-slate-500 font-mono font-bold block mt-0.5">FIELD 3 (KCAL)</span>
                      </div>
                      <div className="mt-3">
                        <span className="text-2xl font-mono font-black text-white">
                          {tsFeeds.length > 0 ? parseFloat(tsFeeds[tsFeeds.length - 1].field3 || '0').toFixed(0) : '------'}
                        </span>
                        <span className="text-[10px] text-slate-500 font-mono ml-1">ккал</span>
                      </div>
                      <div className="mt-1.5 pt-1.5 border-t border-slate-900/60 flex justify-between items-center text-[9px] text-slate-500 font-mono">
                        <span>Күйі:</span>
                        <span className="font-bold text-slate-400">Өлшеулі</span>
                      </div>
                    </div>

                    {/* PULSES/PULSES mapping display */}
                    <div className="bg-slate-900/40 border border-slate-900 p-4 rounded-xl flex flex-col justify-between">
                      <div>
                        <span className="text-[9px] text-cyan-400 font-mono font-black uppercase tracking-widest block leading-3">ЖҮРЕК ТҮРТПЕСІ</span>
                        <span className="text-[8px] text-slate-500 font-mono font-bold block mt-0.5">FIELD 4 (PULSE)</span>
                      </div>
                      <div className="mt-3 flex items-center gap-1">
                        <span className="text-2xl font-mono font-black text-white">
                          {tsFeeds.length > 0 ? parseInt(tsFeeds[tsFeeds.length - 1].field4 || '0') : '------'}
                        </span>
                        <span className="text-[9px] text-rose-500 font-sans animate-pulse">❤️</span>
                      </div>
                      <div className="mt-1.5 pt-1.5 border-t border-slate-900/60 flex justify-between items-center text-[9px] text-slate-500 font-mono">
                        <span>Сенсор:</span>
                        <span className="font-bold text-cyan-400">Импульстік</span>
                      </div>
                    </div>

                  </div>

                  {/* Live Console Terminal log rows */}
                  <div className="bg-slate-950 border border-slate-900 rounded-xl p-3.5 space-y-2">
                    <div className="flex items-center justify-between border-b border-slate-900 pb-1.5">
                      <span className="text-[9px] font-mono text-slate-500 font-bold block uppercase tracking-wide">
                        🖥️ IoT МӘЛІМЕТТЕР ПАКЕТТЕРІ (Latest telemetry records)
                      </span>
                      <span className="text-[8px] text-emerald-400 font-mono">
                        Соңғы синхрондау уақыты: {tsLastFetched || 'Күтілуде...'}
                      </span>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left font-mono text-[10px] text-slate-400 font-bold">
                        <thead>
                          <tr className="text-slate-650 border-b border-slate-900 text-slate-500">
                            <th className="py-1">ПАКЕТ ID</th>
                            <th className="py-1">УАҚЫТЫ (ЖЕРГІЛІКТІ)</th>
                            <th className="py-1 text-center text-white">F1 (SPEED)</th>
                            <th className="py-1 text-center">F2 (DIST)</th>
                            <th className="py-1 text-center text-rose-450 text-rose-400">F3 (KCAL)</th>
                            <th className="py-1 text-center text-cyan-400">F4 (PULSE)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {tsFeeds.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="py-3 text-center text-slate-600 font-sans">
                                Деректерді алу жүктелуде...
                              </td>
                            </tr>
                          ) : (
                            [...tsFeeds].reverse().map((feed) => (
                              <tr key={feed.entry_id} className="border-b border-slate-900/40 hover:bg-slate-900/30 text-[10px]">
                                <td className="py-1 text-slate-300">#{feed.entry_id}</td>
                                <td className="py-1 text-slate-500">{new Date(feed.created_at).toLocaleTimeString()}</td>
                                <td className="py-1 text-center text-white font-mono font-black">{parseFloat(feed.field1 || '0').toFixed(1)}</td>
                                <td className="py-1 text-center font-mono">{parseFloat(feed.field2 || '0').toFixed(2)}</td>
                                <td className="py-1 text-center text-rose-400 font-mono font-black">{parseFloat(feed.field3 || '0').toFixed(0)}</td>
                                <td className="py-1 text-center text-cyan-400 font-mono">{feed.field4 || '0'}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>

                    {tsErrorMessage && (
                      <div className="bg-rose-500/10 border border-rose-500/30 text-rose-400 p-2.5 rounded-lg text-[10px] font-mono mt-1">
                        <strong>Байланыс орнату қатесі:</strong> {tsErrorMessage}
                      </div>
                    )}
                  </div>
                </>
              )}

            </div>
          </div>
        </section>

        {/* 4. SPORTS STATISTICS BOTTOM PANEL (статистика бөлімі төменге ауыстырылды) */}
        <section className="w-full bg-slate-950 border-t border-slate-900 p-6 flex flex-col gap-6">
          
          {/* Header row for statistics */}
          <div className="flex items-center justify-between border-b border-slate-900 pb-4">
            <div className="flex items-center gap-2.5">
              <History className="w-5 h-5 text-emerald-450 text-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.2)]" />
              <h3 className="font-extrabold text-sm tracking-wider uppercase text-slate-100 font-sans">
                Спорттық Жаттығулар Статистикасы Бөлімі
              </h3>
            </div>
            {workoutHistory.length > 0 && (
              <button
                onClick={handleClearAllHistory}
                className="text-xs bg-rose-500/10 hover:bg-rose-550/20 text-rose-450 hover:text-rose-400 border border-rose-500/20 px-3.5 py-1.5 rounded-lg transition-all uppercase font-mono font-bold cursor-pointer"
                id="clear-all-history-btn"
              >
                Барлық статистиканы өшіру (Clear all)
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            
            {/* LEFT BLOCK: BENTO GRID OF OVERALL MEASURES (5-col width) */}
            <div className="xl:col-span-5 space-y-4">
              <h4 className="text-[10px] text-slate-500 uppercase tracking-widest font-mono font-black block">
                Жиынтық Көрсеткіштер (Aggregated achievements)
              </h4>
              
              <div className="grid grid-cols-2 gap-3">
                
                <div className="bg-slate-900/40 border border-slate-900 p-4.5 rounded-xl flex flex-col justify-between shadow-sm duration-150 transition-all hover:border-slate-800/80">
                  <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Жалпы қашықтық</span>
                  <div className="mt-2.5 flex items-baseline gap-1">
                    <span className="text-2xl font-black text-emerald-400 font-mono">
                      {overallDistance.toFixed(2)}
                    </span>
                    <span className="text-xs text-slate-400 font-mono">км</span>
                  </div>
                </div>

                <div className="bg-slate-900/40 border border-slate-900 p-4.5 rounded-xl flex flex-col justify-between shadow-sm duration-150 transition-all hover:border-slate-800/80">
                  <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Жалпы калория</span>
                  <div className="mt-2.5 flex items-baseline gap-1">
                    <span className="text-2xl font-black text-rose-400 font-mono">
                      {overallCalories.toFixed(0)}
                    </span>
                    <span className="text-xs text-slate-400 font-mono">ккал</span>
                  </div>
                </div>

                <div className="bg-slate-900/40 border border-slate-900 p-4.5 rounded-xl flex flex-col justify-between shadow-sm duration-150 transition-all hover:border-slate-800/80">
                  <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Жалпы уақыт</span>
                  <div className="mt-2.5 flex items-baseline gap-1">
                    <span className="text-2xl font-black text-cyan-400 font-mono">
                      {formatTime(overallTime)}
                    </span>
                    <span className="text-xs text-slate-500 font-mono">мин</span>
                  </div>
                </div>

                <div className="bg-slate-900/40 border border-slate-900 p-4.5 rounded-xl flex flex-col justify-between shadow-sm duration-150 transition-all hover:border-slate-800/80">
                  <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Жиналған Койн</span>
                  <div className="mt-2.5 flex items-baseline gap-1">
                    <span className="text-2xl font-black text-amber-400 font-mono">
                      {overallCoins}
                    </span>
                    <span className="text-xs text-slate-400 font-mono">коин</span>
                  </div>
                </div>

              </div>

              {/* Total sessions rank banner */}
              <div className="bg-slate-900/60 border border-slate-900 p-4 rounded-xl flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-500/10 flex items-center justify-center border border-indigo-500/15 text-indigo-400">
                    <TrendingUp className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 font-mono block uppercase leading-none mb-1">Аяқталған жаттығулар</span>
                    <span className="text-xs font-extrabold text-[#f1f5f9] font-sans">
                      {workoutHistory.length} сәтті сессия жазылды
                    </span>
                  </div>
                </div>
                
                {workoutHistory.length >= 5 ? (
                  <span className="text-[10px] bg-yellow-500/15 text-yellow-400 border border-yellow-500/20 px-2.5 py-0.5 rounded-full font-bold">
                    Про-спортшы
                  </span>
                ) : workoutHistory.length > 0 ? (
                  <span className="text-[10px] bg-emerald-500/15 text-emerald-400 border border-emerald-500/20 px-2.5 py-0.5 rounded-full font-bold">
                    Талпынушы
                  </span>
                ) : (
                  <span className="text-[10px] bg-slate-900 text-slate-500 border border-slate-800 px-2.5 py-0.5 rounded-full font-bold">
                    Жаңадан
                  </span>
                )}
              </div>

            </div>

            {/* RIGHT BLOCK: HISTORY OF LOGGING SESSIONS (7-col width) */}
            <div className="xl:col-span-7 space-y-4">
              <h4 className="text-[10px] text-slate-500 uppercase tracking-widest font-mono font-black block">
                Жаттығулардың тізімі (Workout History Logs)
              </h4>

              {workoutHistory.length === 0 ? (
                <div className="border border-dashed border-slate-900 p-8 rounded-xl text-center space-y-3">
                  <div className="w-12 h-12 bg-slate-100/5 rounded-full flex items-center justify-center mx-auto text-slate-500">
                    <Activity className="w-6 h-6 text-slate-400 animate-pulse" />
                  </div>
                  <p className="text-xs text-slate-450 font-sans">
                    Велотренажер жаттығуларының тарихы бос.
                  </p>
                  <p className="text-[10px] text-slate-500 font-mono leading-relaxed max-w-sm mx-auto">
                    Педальді айналдырып, көрсеткіштерді сақтау үшін қызыл <strong className="text-rose-500">СТОП (АЯҚТАУ)</strong> басқару тетігін басыңыз.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[460px] overflow-y-auto pr-1">
                  {workoutHistory.map((workout) => (
                    <div 
                      key={workout.id}
                      className="bg-slate-900/40 hover:bg-slate-900/80 border border-slate-900 hover:border-slate-800/80 p-4 rounded-xl transition duration-150 relative group text-left"
                    >
                      <button
                        onClick={(e) => handleDeleteSavedWorkout(workout.id, e)}
                        className="absolute top-3 right-3 p-1 rounded-md hover:bg-rose-500/10 text-slate-600 hover:text-rose-400 opacity-0 group-hover:opacity-100 transition-opacity duration-150 cursor-pointer"
                        title="Статистикадан өшіру"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>

                      <div className="flex items-center gap-1.5 text-[9px] text-slate-500 font-mono font-bold uppercase">
                        <Calendar className="w-3 h-3" />
                        <span>{workout.date}</span>
                        <span>•</span>
                        <span className="text-emerald-400 font-semibold">{workout.locationName}</span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 mt-2 text-right">
                        <div>
                          <span className="text-[8px] text-slate-500 block">Уақыты</span>
                          <span className="text-xs font-mono font-bold text-slate-200">
                            {formatTime(workout.time)}
                          </span>
                        </div>
                        <div>
                          <span className="text-[8px] text-slate-500 block">Қашықтық</span>
                          <span className="text-xs font-mono font-bold text-emerald-450 text-emerald-400">
                            {workout.distance.toFixed(2)} км
                          </span>
                        </div>
                        <div>
                          <span className="text-[8px] text-slate-500 block">Коин</span>
                          <span className="text-xs font-mono font-bold text-amber-450 flex items-center justify-end gap-0.5">
                            <span className="inline-block w-1.5 h-1.5 rounded-full bg-amber-400"></span>
                            {workout.totalCoins}
                          </span>
                        </div>
                      </div>

                      <div className="flex justify-between items-center mt-3 pt-2.5 border-t border-slate-900/60 text-[9px] text-slate-500 font-mono">
                        <span>Жүктеме: {workout.resistance} деңгей</span>
                        <span>Қуат: <strong className="text-slate-300">{workout.watts} Вт</strong></span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

            </div>

          </div>

        </section>

      </main>

      {/* 4. HELPFUL DIALOG GAMEPLAY GUIDE PANEL FOOTNOTE BORDER */}
      <footer className="h-6 bg-slate-950 px-6 border-t border-slate-900 text-[10px] font-mono flex items-center justify-between text-slate-500 shrink-0">
        <div>
          <span>Велосипед дөңгелегі айналады! Басқару үшін пернелерді алма-кезек басыңыз немесе авто-қарқынды таңдаңыз.</span>
        </div>
        <div className="flex gap-4">
          <span>Сынып: 10 койн жинағанда автоматты локация өзгереді</span>
          <span>© Велосимулятор v1.60</span>
        </div>
      </footer>

      {/* 5. GORGEOUS WORKOUT COMPLETED SUCCESS POPUP MODAL */}
      {showSuccessDialog && lastCompletedWorkout && (
        <div className="absolute inset-0 bg-slate-950/85 z-50 flex items-center justify-center p-4 backdrop-blur-md">
          <div className="w-full max-w-md bg-slate-900 border-[3px] border-emerald-500/80 rounded-2xl p-6 shadow-[0_15px_50px_rgba(16,185,129,0.25)] relative overflow-hidden transition-all transform scale-100 text-left">
            {/* Glowing top line decorator */}
            <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-emerald-500 via-teal-500 to-indigo-500"></div>

            <button
              onClick={() => setShowSuccessDialog(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white font-black text-sm p-1 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
              id="success-dialog-close-btn"
            >
              ✕
            </button>

            <div className="text-center">
              <div className="w-16 h-16 bg-emerald-500/10 border-2 border-emerald-400 rounded-full flex items-center justify-center mx-auto mb-4 text-emerald-400 animate-bounce">
                <CheckCircle className="w-8 h-8 text-emerald-400 fill-emerald-500/10" />
              </div>

              <span className="text-[10px] text-emerald-400 font-mono tracking-widest font-black uppercase">МӘРЕГЕ ЖЕТТІҢІЗ!</span>
              <h2 className="text-xl font-black text-white font-sans mt-0.5 uppercase tracking-tight">
                Жаттығу Сәтті Аяқталды!
              </h2>
              <p className="text-slate-400 text-xs mt-1 leading-normal">
                Сіздің спорттық көрсеткіштеріңіз статистика бөліміне сәтті сақталды.
              </p>
            </div>

            <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-4 my-4 space-y-3 font-sans">
              <div className="flex justify-between items-center text-xs">
                <div className="flex items-center gap-2 text-slate-400 font-bold">
                  <Clock className="w-3.5 h-3.5 text-slate-500" />
                  <span>Жаттығу уақыты:</span>
                </div>
                <span className="font-mono text-white font-extrabold text-sm">
                  {formatTime(lastCompletedWorkout.time)} б.
                </span>
              </div>

              <div className="flex justify-between items-center text-xs">
                <div className="flex items-center gap-2 text-slate-400 font-bold">
                  <Activity className="w-3.5 h-3.5 text-[#10b981]" />
                  <span>Жалпы қашықтық:</span>
                </div>
                <span className="font-mono text-[#10b981] font-extrabold text-sm">
                  {lastCompletedWorkout.distance.toFixed(2)} км
                </span>
              </div>

              <div className="flex justify-between items-center text-xs">
                <div className="flex items-center gap-2 text-slate-400 font-bold">
                  <Flame className="w-3.5 h-3.5 text-rose-400" />
                  <span>Энергия шығыны:</span>
                </div>
                <span className="font-mono text-rose-400 font-extrabold text-sm">
                  {lastCompletedWorkout.calories.toFixed(1)} ккал
                </span>
              </div>

              <div className="flex justify-between items-center text-xs">
                <div className="flex items-center gap-2 text-slate-400 font-bold">
                  <Award className="w-3.5 h-3.5 text-amber-400" />
                  <span>Жиналған Койндар:</span>
                </div>
                <span className="font-mono text-amber-400 font-extrabold text-sm">
                  +{lastCompletedWorkout.totalCoins} коин
                </span>
              </div>

              <div className="flex justify-between items-center text-xs">
                <div className="flex items-center gap-2 text-slate-400 font-bold">
                  <TrendingUp className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Орташа қуат:</span>
                </div>
                <span className="font-mono text-cyan-400 font-extrabold text-sm">
                  {lastCompletedWorkout.watts} Вт
                </span>
              </div>
            </div>

            {/* Achievement dynamic badge */}
            <div className="bg-gradient-to-r from-amber-500/10 to-yellow-500/10 border border-amber-500/30 rounded-xl p-3 flex items-center gap-3">
              <div className="text-xl">🏆</div>
              <div>
                <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block leading-none mb-1">
                  ТАБЫСТЫ ТАЛПЫНЫС БӘСІ
                </span>
                <span className="text-xs font-bold text-amber-400 font-sans">
                  {lastCompletedWorkout.distance >= 2 
                    ? "«Заңғар Шыңдарды Бағындырушы» кубогы!" 
                    : lastCompletedWorkout.totalCoins >= 10
                    ? "«Олжалы Алтын Велосипедші» атағы!"
                    : "«Жүйрік Қадам» арнайы медалі иегері!"}
                </span>
              </div>
            </div>

            <button
              onClick={() => setShowSuccessDialog(false)}
              className="w-full mt-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black tracking-wider text-xs rounded-xl transition-all shadow-[0_0_12px_rgba(16,185,129,0.3)] uppercase text-center cursor-pointer font-sans"
              id="confirm-complete-ride-stats-btn"
            >
              Керемет, жабу!
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

