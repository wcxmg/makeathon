import React, { useEffect, useRef, useState } from 'react';
import { LocationId, GameCoin, SideDecor } from '../types';
import { sfx } from '../utils/audio';

interface VirtualRoadCanvasProps {
  locationId: LocationId;
  speed: number; // km/h
  cadence: number; // RPM
  autoSteer: boolean;
  onCoinCollected: () => void;
  pedalPhase: number; // 0 to 2*PI representing physical pedal crank angle
}

export const VirtualRoadCanvas: React.FC<VirtualRoadCanvasProps> = ({
  locationId,
  speed,
  cadence,
  autoSteer,
  onCoinCollected,
  pedalPhase,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  
  // Player state: bike position is permanently centered at 0 to fulfill the user request
  // ("велосипед бір орында ортада тұра берсін, тек дөңгелегі айналса жеткілікті")
  const playerX = 0; 
  const [coins, setCoins] = useState<GameCoin[]>([]);
  const [decorations, setDecorations] = useState<SideDecor[]>([]);
  
  // Road bend variables for curve simulation
  const roadCurveRef = useRef<number>(0);
  const targetRoadCurveRef = useRef<number>(0);
  const roadBendCounterRef = useRef<number>(0);

  // Reset coins & decorations when location changes
  useEffect(() => {
    // Generate initial decorations on the road sides
    const newDecor: SideDecor[] = [];
    for (let i = 0; i < 15; i++) {
      newDecor.push({
        id: `decor-${Date.now()}-${i}-${Math.random()}`,
        z: (i / 15),
        // Positioned safely on the road shoulders (outside -1.2 to 1.2)
        x: Math.random() > 0.5 ? 1.35 + Math.random() * 1.4 : -1.35 - Math.random() * 1.4,
        type: getRandomDecorType(locationId),
        scale: 0.7 + Math.random() * 0.8,
      });
    }
    setDecorations(newDecor);

    // Initial coins are aligned on the center path (x: 0) so the centered stationary bike can always collect them
    const initialCoins: GameCoin[] = [];
    for (let i = 0; i < 3; i++) {
      initialCoins.push({
        id: `coin-${Date.now()}-${i}-${Math.random()}`,
        z: 0.2 + (i * 0.3),
        x: 0, // Aligned directly to center for stationary collection
        collected: false,
        angle: Math.random() * Math.PI * 2,
      });
    }
    setCoins(initialCoins);
  }, [locationId]);

  function getRandomDecorType(loc: LocationId): 'tree' | 'rock' | 'building' | 'cactus' | 'flower' | 'shrub' {
    if (loc === 'park') {
      return Math.random() > 0.4 ? 'tree' : (Math.random() > 0.5 ? 'flower' : 'shrub');
    } else if (loc === 'mountain') {
      return Math.random() > 0.4 ? 'rock' : 'shrub'; // mountain rocks & pine shrubs
    } else {
      return 'building'; // city skyscraper blocks
    }
  }

  // Animation & Physics simulation loop
  useEffect(() => {
    let animationFrameId: number;
    let lastTime = performance.now();

    const updateLoop = (now: number) => {
      const dt = (now - lastTime) / 1000;
      lastTime = now;

      // Adjust road curvy sweeps periodically to simulate organic movement
      roadBendCounterRef.current += dt;
      if (roadBendCounterRef.current > 4) {
        roadBendCounterRef.current = 0;
        targetRoadCurveRef.current = (Math.random() * 2 - 1) * 0.8; // curves sweep left or right
      }
      roadCurveRef.current += (targetRoadCurveRef.current - roadCurveRef.current) * dt * 0.6;

      let speedScale = speed / 30; // base scale on 30 km/h speed
      if (speedScale < 0.05) speedScale = 0;

      // 1. Update Coins Depth & Spin
      setCoins(prevCoins => {
        let coinUpdated = prevCoins.map(coin => {
          if (coin.collected) return coin;
          
          // Speed up progress as z increases (simulates realistic perspective warp)
          const zSpeed = (0.05 + coin.z * 0.18) * speedScale * dt * 3.8;
          const nextZ = coin.z + zSpeed;
          const nextAngle = (coin.angle + 4 * dt) % (Math.PI * 2);

          // Check hit detection when coin arrives near the cyclist (z is close to 1)
          if (nextZ >= 0.84 && nextZ <= 0.96) {
            // Since player is always centered (x: 0), hit check is very clean
            const laneDifference = Math.abs(coin.x - playerX);
            if (laneDifference < 0.35) {
              // Collected coin!
              sfx.playCoinSound();
              onCoinCollected();
              return { ...coin, z: nextZ, collected: true, angle: nextAngle };
            }
          }

          return { ...coin, z: nextZ, angle: nextAngle };
        });

        // Discard old, missed or collected coins, and respawn
        coinUpdated = coinUpdated.filter(c => c.z < 1.05 && !c.collected);

        // Fill up to always maintain 3 coins on the horizon
        while (coinUpdated.length < 3) {
          coinUpdated.push({
            id: `coin-${Date.now()}-${Math.random()}`,
            z: 0.04 + Math.random() * 0.08, // spawning at far horizon
            x: 0, // Perfectly aligned on center so stationary trainer can collect!
            collected: false,
            angle: Math.random() * Math.PI * 2,
          });
        }

        return coinUpdated;
      });

      // 2. Update Side Decorations
      setDecorations(prevDecs => {
        let decsUpdated = prevDecs.map(dec => {
          const zSpeed = (0.05 + dec.z * 0.18) * speedScale * dt * 3.8;
          return { ...dec, z: dec.z + zSpeed };
        });

        // Filter out completed ones and respawn
        decsUpdated = decsUpdated.filter(d => d.z < 1.1);

        while (decsUpdated.length < 15) {
          decsUpdated.push({
            id: `decor-${Date.now()}-${Math.random()}`,
            z: 0.0,
            x: Math.random() > 0.5 ? 1.35 + Math.random() * 1.4 : -1.35 - Math.random() * 1.4,
            type: getRandomDecorType(locationId),
            scale: 0.7 + Math.random() * 0.8,
          });
        }

        return decsUpdated;
      });

      // 3. Render Canvas Frame
      drawFrame(now);

      animationFrameId = requestAnimationFrame(updateLoop);
    };

    // Main Draw Function (Draws the highly realistic scenery, road, bicycle & cyclist)
    const drawFrame = (now: number = performance.now()) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const W = canvas.width;
      const H = canvas.height;
      const horizonY = H * 0.44;

      ctx.clearRect(0, 0, W, H);

      // --- SKY BACKGROUND & HORIZON GRADIENT ---
      const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
      if (locationId === 'park') {
        bgGrad.addColorStop(0, '#bae6fd'); // Clear high sky blue
        bgGrad.addColorStop(0.25, '#e0f2fe'); // Morning blue gradient
        bgGrad.addColorStop(0.44, '#f0fdf4'); // Soft misty forest-green horizon light
        bgGrad.addColorStop(0.45, '#15803d'); // Rich healthy grass base
        bgGrad.addColorStop(1, '#052e16'); // Shaded deep soil foreground
      } else if (locationId === 'mountain') {
        bgGrad.addColorStop(0, '#f97316'); // Vibrant Orange dusk sky
        bgGrad.addColorStop(0.2, '#fed7aa'); // Soft peaches and amber glow
        bgGrad.addColorStop(0.44, '#ffedd5'); // Radiant sunlight canyon horizon haze
        bgGrad.addColorStop(0.45, '#451a03'); // Dark warm baked-clay slopes base
        bgGrad.addColorStop(1, '#1c1917'); // Deep stone foreground shadows
      } else {
        // Realistic City (Night Skyline with a subtle mist)
        bgGrad.addColorStop(0, '#020205'); // Deep midnight space black
        bgGrad.addColorStop(0.25, '#090514'); // Cosmic violet
        bgGrad.addColorStop(0.44, '#1e1b4b'); // Faint sapphire highway horizon haze
        bgGrad.addColorStop(0.45, '#030712'); // Dark wet asphalt slate floor
        bgGrad.addColorStop(1, '#020617'); // Shadow city ground focus
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);

      // --- DRAW BACKGROUND PARALLAX SCENE ---
      ctx.save();
      const scrollOffset = roadCurveRef.current * 110;
      
      if (locationId === 'park') {
        // Realistic sun with golden rays
        const sunX = W * 0.72 - scrollOffset * 0.05;
        const sunY = horizonY - 110;
        
        ctx.save();
        ctx.globalAlpha = 0.08;
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 6;
        for (let r = 0; r < 8; r++) {
          const ang = (r * Math.PI) / 4 + (now * 0.00005);
          ctx.beginPath();
          ctx.moveTo(sunX, sunY);
          ctx.lineTo(sunX + Math.cos(ang) * 450, sunY + Math.sin(ang) * 450);
          ctx.stroke();
        }
        ctx.restore();

        // 1. Radiant Sun core glow
        const sunGlow = ctx.createRadialGradient(sunX, sunY, 3, sunX, sunY, 80);
        sunGlow.addColorStop(0, '#ffffff');
        sunGlow.addColorStop(0.25, 'rgba(254, 240, 138, 0.7)');
        sunGlow.addColorStop(0.6, 'rgba(251, 146, 60, 0.2)');
        sunGlow.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = sunGlow;
        ctx.beginPath();
        ctx.arc(sunX, sunY, 80, 0, Math.PI * 2);
        ctx.fill();

        // 2. Far away faint atmospheric forest hills (layered depth)
        ctx.fillStyle = '#0f766e'; // Tealish mountain-forest mist
        ctx.globalAlpha = 0.2;
        ctx.beginPath();
        ctx.moveTo(0, horizonY);
        ctx.lineTo(W * 0.15 - scrollOffset * 0.02, horizonY - 50);
        ctx.lineTo(W * 0.35 - scrollOffset * 0.02, horizonY - 25);
        ctx.lineTo(W * 0.58 - scrollOffset * 0.02, horizonY - 60);
        ctx.lineTo(W * 0.82 - scrollOffset * 0.02, horizonY - 35);
        ctx.lineTo(W, horizonY);
        ctx.fill();
        ctx.globalAlpha = 1.0;

        // 3. Middle range realistic rolling hills (layered green)
        ctx.fillStyle = '#166534'; // Forest green
        ctx.beginPath();
        ctx.moveTo(0, horizonY);
        ctx.bezierCurveTo(
          W * 0.25 - scrollOffset * 0.04, horizonY - 45, 
          W * 0.55 - scrollOffset * 0.04, horizonY - 15, 
          W, horizonY
        );
        ctx.lineTo(W, H);
        ctx.lineTo(0, H);
        ctx.fill();

        // 4. Volumetric clouds with soft under-belly shading
        for (let i = 0; i < 3; i++) {
          const cloudX = ((W * 0.35 * i + now * 0.006) % (W + 300)) - 150;
          const cloudY = horizonY - 130 - (i % 2) * 25;
          
          // Cloud deep shadow
          ctx.fillStyle = 'rgba(15, 23, 42, 0.04)';
          ctx.beginPath();
          ctx.arc(cloudX - 4, cloudY + 4, 22, 0, Math.PI * 2);
          ctx.arc(cloudX + 26, cloudY + 4, 30, 0, Math.PI * 2);
          ctx.arc(cloudX + 56, cloudY + 4, 22, 0, Math.PI * 2);
          ctx.fill();

          // Cloud pure light white representation
          ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
          ctx.beginPath();
          ctx.arc(cloudX, cloudY, 22, 0, Math.PI * 2);
          ctx.arc(cloudX + 30, cloudY, 30, 0, Math.PI * 2);
          ctx.arc(cloudX + 60, cloudY, 22, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (locationId === 'mountain') {
        // High fidelity alpine sunset scenery
        const sunX = W * 0.5 - scrollOffset * 0.03;
        const sunY = horizonY - 8;
        
        ctx.save();
        // Warm mountain rays
        ctx.globalAlpha = 0.12;
        ctx.strokeStyle = '#ea580c';
        ctx.lineWidth = 5;
        for (let r = 0; r < 14; r++) {
          const ang = (r * Math.PI) / 7 - (now * 0.00008);
          ctx.beginPath();
          ctx.moveTo(sunX, sunY);
          ctx.lineTo(sunX + Math.cos(ang) * 450, sunY + Math.sin(ang) * 450);
          ctx.stroke();
        }
        ctx.restore();

        // Glowing dramatic sun orb
        const sunGlow = ctx.createRadialGradient(sunX, sunY, 3, sunX, sunY, 140);
        sunGlow.addColorStop(0, '#ffffff');
        sunGlow.addColorStop(0.2, '#fef08a'); // yellow ring
        sunGlow.addColorStop(0.5, '#ea580c'); // amber envelope
        sunGlow.addColorStop(1, 'rgba(234, 88, 12, 0)');
        ctx.fillStyle = sunGlow;
        ctx.beginPath();
        ctx.arc(sunX, sunY, 140, 0, Math.PI * 2);
        ctx.fill();

        // Solid magnificent layered canyon outline silhouettes
        // Far mountain layers
        ctx.fillStyle = '#1c1917'; // Dark warm slate
        ctx.beginPath();
        ctx.moveTo(0, horizonY);
        ctx.lineTo(W * 0.15 - scrollOffset * 0.05, horizonY - 110);
        ctx.lineTo(W * 0.38 - scrollOffset * 0.05, horizonY - 65);
        ctx.lineTo(W * 0.62 - scrollOffset * 0.05, horizonY - 130);
        ctx.lineTo(W * 0.85 - scrollOffset * 0.05, horizonY - 55);
        ctx.lineTo(W, horizonY);
        ctx.lineTo(W, H);
        ctx.lineTo(0, H);
        ctx.fill();

        // Realistic giant snow-capped alpine peak formations (Near Layer)
        ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
        ctx.shadowBlur = 12;

        // Peak A (Left giant)
        const peakAX = W * 0.28 - scrollOffset * 0.07;
        const peakAY = horizonY - 170;
        ctx.fillStyle = '#2e1c0c'; // Shaded rich brown rock face
        ctx.beginPath();
        ctx.moveTo(0, horizonY);
        ctx.lineTo(peakAX - 100, horizonY);
        ctx.lineTo(peakAX, peakAY);
        ctx.lineTo(peakAX + 130, horizonY);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#442b15'; // Sunset lit face
        ctx.beginPath();
        ctx.moveTo(peakAX, peakAY);
        ctx.lineTo(peakAX + 130, horizonY);
        ctx.lineTo(peakAX + 6, horizonY);
        ctx.closePath();
        ctx.fill();

        // Glacial Snowcap (detailed realistic multi-node snow)
        ctx.fillStyle = '#ffffff'; 
        ctx.beginPath();
        ctx.moveTo(peakAX, peakAY);
        ctx.lineTo(peakAX - 22, peakAY + 42);
        ctx.lineTo(peakAX - 8, peakAY + 35);
        ctx.lineTo(peakAX + 2, peakAY + 48);
        ctx.lineTo(peakAX + 16, peakAY + 38);
        ctx.lineTo(peakAX + 32, peakAY + 48);
        ctx.closePath();
        ctx.fill();

        // Peak B (Right ultra-giant)
        const peakBX = W * 0.76 - scrollOffset * 0.07;
        const peakBY = horizonY - 200;
        ctx.fillStyle = '#1d120a'; // Shaded face
        ctx.beginPath();
        ctx.moveTo(peakBX - 140, horizonY);
        ctx.lineTo(peakBX, peakBY);
        ctx.lineTo(peakBX + 160, horizonY);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#3a210f'; // Illuminated lit face from glowing sunset
        ctx.beginPath();
        ctx.moveTo(peakBX, peakBY);
        ctx.lineTo(peakBX + 160, horizonY);
        ctx.lineTo(peakBX + 12, horizonY);
        ctx.closePath();
        ctx.fill();

        // Snow Cap Peak B
        ctx.fillStyle = '#f1f5f9';
        ctx.beginPath();
        ctx.moveTo(peakBX, peakBY);
        ctx.lineTo(peakBX - 32, peakBY + 55);
        ctx.lineTo(peakBX - 12, peakBY + 48);
        ctx.lineTo(peakBX + 2, peakBY + 65);
        ctx.lineTo(peakBX + 18, peakBY + 50);
        ctx.lineTo(peakBX + 38, peakBY + 60);
        ctx.closePath();
        ctx.fill();

        ctx.shadowBlur = 0; // reset shadow
      } else {
        // High quality metropolitan city at night
        ctx.save();
        // 1. Twinkling, parallax stars
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        for (let s = 0; s < 25; s++) {
          const starX = (s * 83 + now * 0.001) % W;
          const starY = (s * 37) % (horizonY - 30);
          const size = s % 3 === 0 ? 2 : 1;
          ctx.fillRect(starX, starY, size, size);
        }

        // 2. Realistic golden crescent moon with atmospheric halo
        const moonX = W * 0.78 - scrollOffset * 0.02;
        const moonY = horizonY - 140;
        const moonRadius = 22;
        
        const moonGlow = ctx.createRadialGradient(moonX, moonY, 2, moonX, moonY, 45);
        moonGlow.addColorStop(0, 'rgba(253, 224, 71, 0.25)');
        moonGlow.addColorStop(1, 'rgba(238, 242, 255, 0)');
        ctx.fillStyle = moonGlow;
        ctx.beginPath();
        ctx.arc(moonX, moonY, 45, 0, Math.PI * 2);
        ctx.fill();

        // Crescent moon drawing
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(moonX, moonY, moonRadius, Math.PI * 0.15, Math.PI * 1.45);
        ctx.arc(moonX + 6, moonY - 3, moonRadius - 2, Math.PI * 1.45, Math.PI * 0.15, true);
        ctx.closePath();
        ctx.fill();

        // 3. Layered high-density metropolitan buildings with detailed windows
        ctx.fillStyle = '#010005';
        ctx.fillRect(0, horizonY - 45, W, 45);

        ctx.strokeStyle = 'rgba(67, 56, 202, 0.5)';
        ctx.lineWidth = 1;
        for (let i = 0; i < 11; i++) {
          const width = 45 + (i % 3) * 20;
          const height = 80 + (i % 2) * 90 + (i % 4) * 20;
          const x = (i * 105 - scrollOffset * 0.15) % (W + 160) - 100;
          
          const buildingGrad = ctx.createLinearGradient(x, horizonY - height, x, horizonY);
          buildingGrad.addColorStop(0, '#050212');
          buildingGrad.addColorStop(0.5, '#0d082c');
          buildingGrad.addColorStop(1, '#020006');
          ctx.fillStyle = buildingGrad;
          
          ctx.fillRect(x, horizonY - height, width, height);
          ctx.strokeRect(x, horizonY - height, width, height);

          // Tower antenna lighting beacon
          if (i % 2 === 0) {
            ctx.strokeStyle = 'rgba(71, 85, 105, 0.3)';
            ctx.beginPath();
            ctx.moveTo(x + width/2, horizonY - height);
            ctx.lineTo(x + width/2, horizonY - height - 15);
            ctx.stroke();

            if (Math.sin(now * 0.005 + i) > 0.0) {
              ctx.fillStyle = '#f43f5e'; // Blinking warning beacon
              ctx.beginPath();
              ctx.arc(x + width/2, horizonY - height - 15, 2.5, 0, Math.PI * 2);
              ctx.fill();
            }
          }

          // Modern segmented sky windows
          ctx.fillStyle = i % 3 === 0 ? '#38bdf8' : (i % 3 === 1 ? '#e0f2fe' : '#fef08a');
          ctx.globalAlpha = 0.32;
          for (let winY = horizonY - height + 15; winY < horizonY - 10; winY += 24) {
            for (let winX = x + 8; winX < x + width - 8; winX += 14) {
              if (Math.sin(winX * 7 + winY * 13) > 0.15) {
                ctx.fillRect(winX, winY, 3.5, 4);
              }
            }
          }
          ctx.globalAlpha = 1.0;
        }
        ctx.restore();
      }
      ctx.restore();

      // --- PERSPECTIVE ROAD LANES WITH REALISTIC GRADIENT & SHADOWS ---
      const roadWidthBottom = W * 0.72;
      const roadWidthTop = W * 0.06;

      const bottomLeftX = (W / 2) - roadWidthBottom / 2;
      const bottomRightX = (W / 2) + roadWidthBottom / 2;
      const topLeftX = (W / 2) - roadWidthTop / 2;
      const topRightX = (W / 2) + roadWidthTop / 2;

      // Realistic asphalt road gradient
      const roadGrad = ctx.createLinearGradient(W/2, horizonY, W/2, H);
      roadGrad.addColorStop(0, '#1e293b'); // Dark slate at far distance
      roadGrad.addColorStop(0.4, '#334155'); // Soft lighting reflex
      roadGrad.addColorStop(1, '#0f172a'); // Very rich textured near asphalt
      
      ctx.fillStyle = roadGrad;
      ctx.beginPath();
      ctx.moveTo(bottomLeftX, H);
      ctx.lineTo(topLeftX, horizonY);
      ctx.lineTo(topRightX, horizonY);
      ctx.lineTo(bottomRightX, H);
      ctx.closePath();
      ctx.fill();

      // Draw subtle road textures / grain lines for high realism
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.025)';
      ctx.lineWidth = 1;
      for (let rL = 0; rL < 15; rL++) {
        const textY = horizonY + (rL / 15) * (H - horizonY);
        const textW = roadWidthTop + (roadWidthBottom - roadWidthTop) * (rL / 15);
        ctx.beginPath();
        ctx.moveTo(W/2 - textW/2, textY);
        ctx.lineTo(W/2 + textW/2, textY);
        ctx.stroke();
      }
      ctx.restore();

      // Curb styling (Slight steel neon blue in city, pure white-grey elsewhere)
      ctx.strokeStyle = (locationId === 'city') ? '#06b6d4' : '#ffffff';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(bottomLeftX, H);
      ctx.lineTo(topLeftX, horizonY);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(bottomRightX, H);
      ctx.lineTo(topRightX, horizonY);
      ctx.stroke();

      // Scrolling street markers & roadside stakes running by
      const totalRumbleStrips = 16;
      const rumbleSpeedFactor = (now * speed * 0.015) % 100;
      
      for (let i = 0; i < totalRumbleStrips; i++) {
        let z = (i / totalRumbleStrips + rumbleSpeedFactor / 100) % 1.0;
        const depthCurve = z * z;
        const currentY = horizonY + depthCurve * (H - horizonY);
        const currentW = roadWidthTop + (roadWidthBottom - roadWidthTop) * depthCurve;
        const currentRoadCenter = W / 2;

        const leftX = currentRoadCenter - currentW / 2;
        const rightX = currentRoadCenter + currentW / 2;
        const stripHeight = Math.max(2.2, 28 * depthCurve);
        
        // High contrast side edge markers (Stripe Curb)
        ctx.fillStyle = i % 2 === 0 ? '#ef4444' : '#f8fafc';
        ctx.fillRect(leftX - 10 * depthCurve, currentY, Math.max(2, 6 * depthCurve), stripHeight);
        ctx.fillRect(rightX + 4 * depthCurve, currentY, Math.max(2, 6 * depthCurve), stripHeight);

        // Center line dash divider
        if (i % 2 === 0) {
          ctx.fillStyle = 'rgba(255, 244, 210, 0.7)'; // Highway warm dash
          const dashW = Math.max(1, 3.8 * depthCurve);
          ctx.fillRect(currentRoadCenter - dashW / 2, currentY, dashW, stripHeight * 1.55);
        }

        // --- HIGH RESOLUTION HIGHWAY LAMP POSTS WITH LIGHT COGN ES (Realism in City!) ---
        if (locationId === 'city' && i % 4 === 0 && depthCurve > 0.12) {
          const lhH = 110 * depthCurve;
          const lhW = Math.max(2, 7 * depthCurve);
          
          // Draw Streetlights on left shoulder
          ctx.save();
          ctx.fillStyle = '#64748b'; // Slate steel post
          ctx.fillRect(leftX - 35 * depthCurve, currentY - lhH, lhW, lhH);
          
          // Arm extending over road
          ctx.fillRect(leftX - 35 * depthCurve, currentY - lhH, 18 * depthCurve, lhW);
          
          // Lamp head casting spotlight cone
          ctx.fillStyle = '#fef08a';
          ctx.fillRect(leftX - 19 * depthCurve, currentY - lhH, 5 * depthCurve, 3 * depthCurve);

          // Volumetric cone spotlight projected down onto asphalt (REALISM!)
          const lightCone = ctx.createLinearGradient(0, currentY - lhH, 0, currentY);
          lightCone.addColorStop(0, 'rgba(254, 240, 138, 0.28)');
          lightCone.addColorStop(0.5, 'rgba(254, 240, 138, 0.12)');
          lightCone.addColorStop(1, 'rgba(254, 240, 138, 0)');
          ctx.fillStyle = lightCone;
          
          ctx.beginPath();
          ctx.moveTo(leftX - 22 * depthCurve, currentY - lhH + 3 * depthCurve);
          ctx.lineTo(leftX - 60 * depthCurve, currentY);
          ctx.lineTo(leftX + 20 * depthCurve, currentY);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        // --- HIGH QUALITY DELINEATOR STAKES (REFLECTIVE ROAD SIDE POSTS) ---
        if (locationId !== 'city' && i % 3 === 0 && depthCurve > 0.08) {
          const stakeH = 45 * depthCurve;
          const stakeW = Math.max(2, 7 * depthCurve);
          
          // Left side reflector post
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(leftX - 25 * depthCurve, currentY - stakeH, stakeW, stakeH);
          ctx.fillStyle = '#ef4444'; // Red reflector stripe
          ctx.fillRect(leftX - 25 * depthCurve, currentY - stakeH + 6 * depthCurve, stakeW, 4 * depthCurve);

          // Right side reflector post
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(rightX + 18 * depthCurve, currentY - stakeH, stakeW, stakeH);
          ctx.fillStyle = '#22c55e'; // Green reflector stripe
          ctx.fillRect(rightX + 18 * depthCurve, currentY - stakeH + 6 * depthCurve, stakeW, 4 * depthCurve);
        }
      }

      // --- SCENERY OBJECTS WITH HIGH QUALITY GRADIENTS ---
      const sortedDecs = [...decorations].sort((a, b) => a.z - b.z);
      sortedDecs.forEach(dec => {
        const depthCurve = dec.z * dec.z;
        const currentY = horizonY + depthCurve * (H - horizonY);
        const currentW = roadWidthTop + (roadWidthBottom - roadWidthTop) * depthCurve;
        const roadCenter = W / 2;

        const objectX = roadCenter + dec.x * (currentW / 2);
        const scale = depthCurve * dec.scale * 1.6;

        if (scale < 0.1) return;

        ctx.save();
        ctx.translate(objectX, currentY);

        if (dec.type === 'tree') {
          // Dual Tree types for high dynamic variety
          if (dec.scale > 1.1) {
            // Deciduous Tree: organic rounded volumetric foliage layers
            // Bark trunk with shaded offset
            ctx.fillStyle = '#3b2314'; 
            ctx.fillRect(-3 * scale, -12 * scale, 6 * scale, 14 * scale);

            // Shaded overlapping round foliage crowns
            ctx.save();
            ctx.shadowColor = 'rgba(0, 0, 0, 0.2)';
            ctx.shadowBlur = 4 * scale;

            ctx.fillStyle = '#065f46'; // Shadow base back crown
            ctx.beginPath();
            ctx.arc(0, -22 * scale, 16 * scale, 0, Math.PI * 2);
            ctx.fill();

            // Midtone foliage
            ctx.fillStyle = '#047857';
            ctx.beginPath();
            ctx.arc(-7 * scale, -18 * scale, 12 * scale, 0, Math.PI * 2);
            ctx.arc(7 * scale, -18 * scale, 12 * scale, 0, Math.PI * 2);
            ctx.fill();

            // Sunny highlight crown face
            ctx.fillStyle = '#10b981';
            ctx.beginPath();
            ctx.arc(-2 * scale, -24 * scale, 11 * scale, 0, Math.PI * 2);
            ctx.arc(4 * scale, -22 * scale, 9 * scale, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          } else {
            // Volumetric majestic Pine tree (conical layered branches)
            ctx.fillStyle = '#451a03'; // Wooden bark
            ctx.fillRect(-2.5 * scale, -10 * scale, 5 * scale, 12 * scale);

            const layersY = [-10, -22, -32];
            const layersW = [22, 17, 12];
            const layersH = [16, 14, 11];

            for (let l = 0; l < 3; l++) {
              const coneGrad = ctx.createLinearGradient(-layersW[l] * scale, 0, layersW[l] * scale, 0);
              coneGrad.addColorStop(0, '#0f2914'); 
              coneGrad.addColorStop(0.35, '#15803d'); 
              coneGrad.addColorStop(1, '#22c55e'); 

              ctx.fillStyle = coneGrad;
              ctx.beginPath();
              ctx.moveTo(0, (layersY[l] - layersH[l]) * scale);
              ctx.lineTo(-layersW[l]/2 * scale, layersY[l] * scale);
              ctx.lineTo(layersW[l]/2 * scale, layersY[l] * scale);
              ctx.closePath();
              ctx.fill();
            }
          }
        } else if (dec.type === 'rock') {
          // Shaded high-polygon 3D slate boulder formation with rock strata texturing
          ctx.fillStyle = '#3c4043'; 
          ctx.beginPath();
          ctx.moveTo(-16 * scale, 0);
          ctx.lineTo(-12 * scale, -22 * scale);
          ctx.lineTo(4 * scale, -26 * scale);
          ctx.lineTo(16 * scale, -12 * scale);
          ctx.lineTo(14 * scale, 0);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = '#70757a'; // Sunset light face
          ctx.beginPath();
          ctx.moveTo(0, -25 * scale);
          ctx.lineTo(16 * scale, -12 * scale);
          ctx.lineTo(14 * scale, 0);
          ctx.lineTo(2 * scale, 0);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = '#e8eaed'; // peak sun glaze ridge
          ctx.beginPath();
          ctx.moveTo(-12 * scale, -22 * scale);
          ctx.lineTo(4 * scale, -26 * scale);
          ctx.lineTo(0, 0);
          ctx.closePath();
          ctx.fill();

          // Horizontal rock splits (adds amazing stone realism)
          ctx.strokeStyle = '#202124';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(-10 * scale, -10 * scale);
          ctx.lineTo(12 * scale, -4 * scale);
          ctx.moveTo(-6 * scale, -17 * scale);
          ctx.lineTo(6 * scale, -13 * scale);
          ctx.stroke();
        } else if (dec.type === 'building') {
          // High-end skyscraper with glass pane reflections
          const towerH = 135 * scale;
          const towerW = 46 * scale;
          
          const glassGrad = ctx.createLinearGradient(-towerW/2, -towerH, towerW/2, 0);
          glassGrad.addColorStop(0, '#100b2e');
          glassGrad.addColorStop(0.5, '#1e1b4b');
          glassGrad.addColorStop(1, '#02000a');
          
          ctx.fillStyle = glassGrad;
          ctx.strokeStyle = '#6366f1';
          ctx.lineWidth = 2 * scale;
          ctx.fillRect(-towerW / 2, -towerH, towerW, towerH);
          ctx.strokeRect(-towerW / 2, -towerH, towerW, towerH);

          // Twinkling matrix grid window panels
          ctx.fillStyle = '#fef08a';
          ctx.globalAlpha = 0.65;
          const columns = 3;
          const rows = 6;
          for (let r = 0; r < rows; r++) {
            for (let c = 0; c < columns; c++) {
              if (Math.sin(r * 3 + c + now * 0.0012) > -0.15) {
                ctx.fillRect(
                  -towerW/2 + 6*scale + c * 13 * scale, 
                  -towerH + 10*scale + r * 20 * scale, 
                  5 * scale, 5 * scale
                );
              }
            }
          }
          ctx.globalAlpha = 1.0;
        } else {
          // Rounded organic bushes and botanical flora
          ctx.fillStyle = '#064e3b'; // shadow core
          ctx.beginPath();
          ctx.arc(0, -6 * scale, 11 * scale, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#166534'; // leafy midtone
          ctx.beginPath();
          ctx.arc(-6 * scale, -5 * scale, 8 * scale, 0, Math.PI * 2);
          ctx.arc(6 * scale, -5 * scale, 8 * scale, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#22c55e'; // Highlight green leaves top
          ctx.beginPath();
          ctx.arc(0, -10 * scale, 8 * scale, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      });

      // --- REAL TIME GOLDEN PROGRESS COINS ---
      coins.forEach(coin => {
        if (coin.collected) return;

        const depthCurve = coin.z * coin.z;
        const currentY = horizonY + depthCurve * (H - horizonY);
        const currentW = roadWidthTop + (roadWidthBottom - roadWidthTop) * depthCurve;
        const roadCenter = W / 2;

        const coinX = roadCenter + coin.x * (currentW / 2);
        const r = Math.max(2, 24 * depthCurve);

        if (depthCurve < 0.04) return;

        ctx.save();
        ctx.translate(coinX, currentY);
        ctx.scale(Math.abs(Math.sin(coin.angle)), 1); // Real spinning momentum

        const goldGrad = ctx.createRadialGradient(0, -r, 1, 0, -r, r);
        goldGrad.addColorStop(0, '#fef08a'); // Central intense gold highlight
        goldGrad.addColorStop(0.35, '#f59e0b'); // Warm yellow metal
        goldGrad.addColorStop(1, '#9a3412'); // Rich bronze borders

        ctx.shadowColor = '#fbbf24';
        ctx.shadowBlur = 12 * depthCurve;

        ctx.fillStyle = goldGrad;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(1, 2.5 * depthCurve);
        ctx.beginPath();
        ctx.arc(0, -r, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.shadowBlur = 0; // restore
        ctx.fillStyle = '#ffffff';
        ctx.font = `bold ${Math.max(5, Math.floor(r * 1.15))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('$', 0, -r + 0.5);

        ctx.restore();
      });

      // --- DUST & PERSPECTIVE WIND STREAM STREAKS OF SPEED ---
      if (speed > 1) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.lineWidth = 1;
        const totalParticles = 12;
        for (let p = 0; p < totalParticles; p++) {
          const ptZ = ((p / totalParticles) + (now * speed * 0.0004)) % 1.0;
          const ptY = horizonY + ptZ * ptZ * (H - horizonY);
          const ptW = roadWidthTop + (roadWidthBottom - roadWidthTop) * ptZ * ptZ;
          const ptX = (W / 2) + ((Math.sin(p * 45) * 1.5) * (ptW / 2));
          const len = speed * 1.35 * ptZ; 
          ctx.beginPath();
          ctx.moveTo(ptX, ptY);
          ctx.lineTo(ptX, ptY + len);
          ctx.stroke();
        }
        ctx.restore();
      }

      // ===============================================
      // --- DRAW THE HYPER-REALISTIC PRO ROAD CYCLIST ---
      // ===============================================
      const bikeX = W / 2;
      const bikeY = H - 15; // Anchor directly at the bottom
      const scale = 0.95; // Keeps everything balanced and tidy

      ctx.save();
      ctx.translate(bikeX, bikeY);

      // Natural, smooth frame-sway based on pedaling cadence and speed effort
      const speedFactor = Math.min(1.2, speed / 15);
      const riderSway = Math.sin(pedalPhase) * 2.5 * scale * speedFactor;

      // 1. Sleek, radial bicycle contact asphalt shadow
      const bikeShadow = ctx.createRadialGradient(0, -6, 1, 0, -6, 36 * scale);
      bikeShadow.addColorStop(0, 'rgba(2, 6, 23, 0.85)');
      bikeShadow.addColorStop(0.6, 'rgba(15, 23, 42, 0.4)');
      bikeShadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = bikeShadow;
      ctx.beginPath();
      ctx.ellipse(0, -3 * scale, 9 * scale, 25 * scale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Carbon Bike Frame Node Angles
      const wheelCenterY = -28 * scale;
      const bbY = -35 * scale; // Bottom Bracket Core
      const bbX = 0;
      const seatClusterY = -78 * scale;
      const seatClusterX = riderSway * 0.15;
      const headtubeY = -105 * scale;
      const headtubeX = riderSway * 0.25;

      // 2. Front Wheel (rendered in perspective, with depth!)
      const frontWheelX = headtubeX;
      const frontWheelY = headtubeY + 36 * scale;
      const frontWheelRadY = 16 * scale; 
      const frontWheelRadX = 2.4 * scale; 

      ctx.save();
      const tireGrad = ctx.createLinearGradient(frontWheelX - 3, 0, frontWheelX + 3, 0);
      tireGrad.addColorStop(0, '#020617');
      tireGrad.addColorStop(0.5, '#1e293b');
      tireGrad.addColorStop(1, '#020617');
      ctx.fillStyle = tireGrad;
      
      ctx.beginPath();
      ctx.ellipse(frontWheelX, frontWheelY, frontWheelRadX, frontWheelRadY, 0, 0, Math.PI * 2);
      ctx.fill();

      // Steel spoke tension wire representation
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.25)';
      ctx.lineWidth = 0.75;
      for (let s = 0; s < 6; s++) {
        const offsetAng = s * Math.PI / 3;
        ctx.beginPath();
        ctx.moveTo(frontWheelX, frontWheelY);
        ctx.lineTo(frontWheelX + Math.cos(offsetAng) * frontWheelRadX, frontWheelY + Math.sin(offsetAng) * frontWheelRadY);
        ctx.stroke();
      }
      ctx.restore();

      // 3. Spinning Rear Carbon Wheel with detailed hub cassette and gold chain
      const wheelRadiusY = 22 * scale;
      const wheelRadiusX = 3.2 * scale;  

      ctx.save();
      ctx.translate(0, wheelCenterY);

      // Deep graphite performance tire wall
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.ellipse(0, 0, wheelRadiusX, wheelRadiusY, 0, 0, Math.PI * 2);
      ctx.fill();

      // Carbon weave inner structural rim strip
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2.2 * scale;
      ctx.beginPath();
      ctx.ellipse(0, 0, wheelRadiusX - 0.7 * scale, wheelRadiusY - 1.6 * scale, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Spokes spinning (high performance representation)
      const spokeAngle = (pedalPhase * 3.8) % (Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.lineWidth = 0.8;
      for (let s = 0; s < 14; s++) {
        const offsetAng = (s * Math.PI / 7) + spokeAngle;
        const sX = Math.cos(offsetAng) * (wheelRadiusX - 1.2 * scale);
        const sY = Math.sin(offsetAng) * (wheelRadiusY - 2.8 * scale);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(sX, sY);
        ctx.stroke();
      }

      // Silver alloy multi-speed cassette sprocket
      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(-1.5 * scale, 0, 5 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Chain linking cassette to front chainring
      ctx.strokeStyle = '#fbbf24'; // Premium brass gold racing chain
      ctx.lineWidth = 1.2 * scale;
      ctx.beginPath();
      ctx.moveTo(-1.2 * scale, 3.8 * scale);
      ctx.lineTo(-2.2 * scale, 12 * scale);
      ctx.stroke();
      ctx.restore();

      // 4. Matte Carbon aerodynamic road bike frame tubes
      const frameColor = '#10b981'; // Emerald racing green
      const frameColorDark = '#047857'; // Deep shaded green
      
      ctx.strokeStyle = frameColor;
      ctx.lineWidth = 4 * scale;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Symmetric Rear Seatstays
      ctx.beginPath();
      ctx.moveTo(seatClusterX, seatClusterY);
      ctx.lineTo(-3.6 * scale, wheelCenterY);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(seatClusterX, seatClusterY);
      ctx.lineTo(3.6 * scale, wheelCenterY);
      ctx.stroke();

      // Symmetric Chainstays
      ctx.beginPath();
      ctx.moveTo(bbX, bbY);
      ctx.lineTo(-3.6 * scale, wheelCenterY);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(bbX, bbY);
      ctx.lineTo(3.6 * scale, wheelCenterY);
      ctx.stroke();

      // Dynamic Frame Triangles (Aero Seat Tube, Down Tube, Top Tube)
      ctx.strokeStyle = frameColorDark;
      ctx.beginPath();
      ctx.moveTo(bbX, bbY);
      ctx.lineTo(seatClusterX, seatClusterY);
      ctx.stroke();

      ctx.strokeStyle = frameColor;
      ctx.beginPath();
      ctx.moveTo(bbX, bbY);
      ctx.lineTo(headtubeX, headtubeY - 3 * scale);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(seatClusterX, seatClusterY);
      ctx.lineTo(headtubeX, headtubeY - 5 * scale);
      ctx.stroke();

      // Sport Front fork legs
      ctx.strokeStyle = '#059669';
      ctx.lineWidth = 3.2 * scale;
      ctx.beginPath();
      ctx.moveTo(headtubeX, headtubeY);
      ctx.lineTo(headtubeX - 2.5 * scale, headtubeY + 16 * scale);
      ctx.moveTo(headtubeX, headtubeY);
      ctx.lineTo(headtubeX + 2.5 * scale, headtubeY + 16 * scale);
      ctx.stroke();

      // Custom aero details: Bottle cage and water bottles on down & seat tube
      ctx.fillStyle = '#f8fafc'; // White bottle with green caps
      ctx.fillRect(bbX + (headtubeX - bbX) * 0.45 - 1.5 * scale, bbY + (headtubeY - bbY) * 0.45 - 8 * scale, 3 * scale, 7 * scale);
      ctx.fillStyle = '#10b981';
      ctx.fillRect(bbX + (headtubeX - bbX) * 0.45 - 1 * scale, bbY + (headtubeY - bbY) * 0.45 - 10 * scale, 2 * scale, 2 * scale);

      // 5. Racing Carbon Saddle & Red LEDs
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2.6 * scale;
      ctx.beginPath();
      ctx.moveTo(seatClusterX, seatClusterY);
      ctx.lineTo(seatClusterX, seatClusterY - 9 * scale);
      ctx.stroke();

      // Blinking tail strobe light
      if (Math.floor(now / 180) % 2 === 0) {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(seatClusterX, seatClusterY - 5 * scale, 2.8 * scale, 0, Math.PI * 2);
        ctx.fill();
      }

      // anatomical relief racing cut-out saddle
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.roundRect(seatClusterX - 5.5 * scale, seatClusterY - 10.5 * scale, 11 * scale, 2.5 * scale, 1.2);
      ctx.fill();

      // 6. Fluid Leg Movements, Muscular Definitions & Cleated BOA Shoes (Pedaling)
      const leftAngle = pedalPhase;
      const rightAngle = pedalPhase + Math.PI;
      const crankLength = 11 * scale;

      const hipLY = seatClusterY - 11 * scale;
      const hipLX = -5.5 * scale + riderSway * 0.35;
      const hipRY = seatClusterY - 11 * scale;
      const hipRX = 5.5 * scale + riderSway * 0.35;

      // --- Left Pedaler Leg & Shoe ---
      const lpX = bbX - 10.5 * scale + Math.cos(leftAngle) * 2.2 * scale;
      const lpY = bbY + Math.sin(leftAngle) * crankLength;

      // Crank arms
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2.8 * scale;
      ctx.beginPath();
      ctx.moveTo(bbX, bbY);
      ctx.lineTo(lpX, lpY);
      ctx.stroke();

      const kneeLX = hipLX - 7.5 * scale;
      const kneeLY = hipLY + 12 * scale + Math.sin(leftAngle) * 5.2 * scale;

      // Thigh with athletic muscle modeling definition
      const leftThighGrad = ctx.createLinearGradient(hipLX, hipLY, kneeLX, kneeLY);
      leftThighGrad.addColorStop(0, '#f43f5e'); // Bib tight material (Red/Rose sports team kit)
      leftThighGrad.addColorStop(0.55, '#f43f5e');
      leftThighGrad.addColorStop(1, '#fda4af'); // Muscular flex reflection
      ctx.strokeStyle = leftThighGrad;
      ctx.lineWidth = 6 * scale;
      ctx.beginPath();
      ctx.moveTo(hipLX, hipLY);
      ctx.lineTo(kneeLX, kneeLY);
      ctx.stroke();

      // Calf & Tanned muscular leg highlights
      const leftShinGrad = ctx.createLinearGradient(kneeLX, kneeLY, lpX, lpY);
      leftShinGrad.addColorStop(0, '#fca5a5'); // Athlete tan skin
      leftShinGrad.addColorStop(1, '#fecdd3'); // Highlights
      ctx.strokeStyle = leftShinGrad;
      ctx.lineWidth = 3.8 * scale;
      ctx.beginPath();
      ctx.moveTo(kneeLX, kneeLY);
      ctx.lineTo(lpX, lpY);
      ctx.stroke();

      // Professional white high-top cycling sock
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 4 * scale;
      ctx.beginPath();
      ctx.moveTo(lpX + (kneeLX - lpX) * 0.25, lpY + (kneeLY - lpY) * 0.25);
      ctx.lineTo(lpX, lpY);
      ctx.stroke();

      // BOA dial cycling shoe with distinct neon cleats
      ctx.fillStyle = '#1e293b'; // Carbon black shoe
      ctx.beginPath();
      ctx.roundRect(lpX - 3.5 * scale, lpY - 2 * scale, 7 * scale, 4 * scale, 1.5);
      ctx.fill();
      ctx.fillStyle = '#10b981'; // Green cleat sole highlight
      ctx.fillRect(lpX - 2.5 * scale, lpY + 1.2 * scale, 5 * scale, 1 * scale);


      // --- Right Pedaler Leg & Shoe ---
      const rpX = bbX + 10.5 * scale + Math.cos(rightAngle) * 2.2 * scale;
      const rpY = bbY + Math.sin(rightAngle) * crankLength;

      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2.8 * scale;
      ctx.beginPath();
      ctx.moveTo(bbX, bbY);
      ctx.lineTo(rpX, rpY);
      ctx.stroke();

      const kneeRX = hipRX + 7.5 * scale;
      const kneeRY = hipRY + 12 * scale + Math.sin(rightAngle) * 5.2 * scale;

      // Thigh with muscular modeling definition
      const rightThighGrad = ctx.createLinearGradient(hipRX, hipRY, kneeRX, kneeRY);
      rightThighGrad.addColorStop(0, '#f43f5e');
      rightThighGrad.addColorStop(0.55, '#f43f5e');
      rightThighGrad.addColorStop(1, '#fda4af');
      ctx.strokeStyle = rightThighGrad;
      ctx.lineWidth = 6 * scale;
      ctx.beginPath();
      ctx.moveTo(hipRX, hipRY);
      ctx.lineTo(kneeRX, kneeRY);
      ctx.stroke();

      // Calf & Athlete tan skin highlights
      const rightShinGrad = ctx.createLinearGradient(kneeRX, kneeRY, rpX, rpY);
      rightShinGrad.addColorStop(0, '#fca5a5');
      rightShinGrad.addColorStop(1, '#fecdd3');
      ctx.strokeStyle = rightShinGrad;
      ctx.lineWidth = 3.8 * scale;
      ctx.beginPath();
      ctx.moveTo(kneeRX, kneeRY);
      ctx.lineTo(rpX, rpY);
      ctx.stroke();

      // Socks
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 4 * scale;
      ctx.beginPath();
      ctx.moveTo(rpX + (kneeRX - rpX) * 0.25, rpY + (kneeRY - rpY) * 0.25);
      ctx.lineTo(rpX, rpY);
      ctx.stroke();

      // BOA dial cycling shoe
      ctx.fillStyle = '#1e293b'; 
      ctx.beginPath();
      ctx.roundRect(rpX - 3.5 * scale, rpY - 2 * scale, 7 * scale, 4 * scale, 1.5);
      ctx.fill();
      ctx.fillStyle = '#10b981'; 
      ctx.fillRect(rpX - 2.5 * scale, rpY + 1.2 * scale, 5 * scale, 1 * scale);


      // 7. Dynamic Upper Torso & Elite Cycling Team Jersey with realistic folds
      const pelvisX = seatClusterX + riderSway * 0.4;
      const pelvisY = seatClusterY - 11 * scale;
      const shouldersX = headtubeX + riderSway * 0.75;
      const shouldersY = headtubeY - 18 * scale;

      // Volumetric cycling jersey
      const jerseyGrad = ctx.createLinearGradient(pelvisX, pelvisY, shouldersX, shouldersY);
      jerseyGrad.addColorStop(0, '#06b6d4'); // Deep turquoise blue
      jerseyGrad.addColorStop(0.6, '#0891b2'); // Racing cyan
      jerseyGrad.addColorStop(1, '#22d3ee'); // Neon highlight shoulder pad
      ctx.fillStyle = jerseyGrad;
      ctx.beginPath();
      ctx.moveTo(pelvisX - 9 * scale, pelvisY);
      ctx.lineTo(pelvisX + 9 * scale, pelvisY);
      ctx.lineTo(shouldersX + 11 * scale, shouldersY);
      ctx.lineTo(shouldersX - 11 * scale, shouldersY);
      ctx.closePath();
      ctx.fill();

      // High visibility central gold racing stripe
      const foldGrad = ctx.createLinearGradient(pelvisX - 2, 0, pelvisX + 2, 0);
      foldGrad.addColorStop(0, '#b45309');
      foldGrad.addColorStop(0.5, '#fbbf24'); // Shining gold
      foldGrad.addColorStop(1, '#b45309');
      ctx.fillStyle = foldGrad;
      ctx.beginPath();
      ctx.moveTo(pelvisX - 2 * scale, pelvisY);
      ctx.lineTo(pelvisX + 2 * scale, pelvisY);
      ctx.lineTo(shouldersX + 2.4 * scale, shouldersY);
      ctx.lineTo(shouldersX - 2.4 * scale, shouldersY);
      ctx.closePath();
      ctx.fill();

      // 3 rear cargo pockets filled with energy gels
      ctx.fillStyle = '#01579b'; // Dark team slate blue
      ctx.fillRect(pelvisX - 8.5 * scale, pelvisY - 7 * scale, 5 * scale, 7 * scale);
      ctx.fillRect(pelvisX - 2.5 * scale, pelvisY - 7 * scale, 5 * scale, 7 * scale);
      ctx.fillRect(pelvisX + 3.5 * scale, pelvisY - 7 * scale, 5 * scale, 7 * scale);

      // Energy gel wrapper sticking out
      ctx.fillStyle = '#e11d48'; // Rose energy gel
      ctx.fillRect(pelvisX - 7 * scale, pelvisY - 11 * scale, 2.5 * scale, 4 * scale);

      // Water bottle details
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(pelvisX - 1.5 * scale, pelvisY - 12 * scale, 3 * scale, 5 * scale);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(pelvisX - 0.8 * scale, pelvisY - 14 * scale, 1.6 * scale, 2 * scale);

      // Strong gloved arms reaching handlebars hoods
      ctx.restore(); // escape bike translate to restore normal coordinate scales
      
      ctx.save();
      ctx.translate(bikeX, bikeY);

      ctx.strokeStyle = '#fee2e2'; // Sleeveless summer glove skin reveal
      ctx.lineWidth = 3 * scale;
      ctx.lineCap = 'round';
      
      // Left arm and knuckles gripped
      ctx.beginPath();
      ctx.moveTo(shouldersX - 10 * scale, shouldersY + 2 * scale);
      ctx.lineTo(headtubeX - 12 * scale, headtubeY + 1 * scale);
      ctx.stroke();

      // Right arm
      ctx.beginPath();
      ctx.moveTo(shouldersX + 10 * scale, shouldersY + 2 * scale);
      ctx.lineTo(headtubeX + 12 * scale, headtubeY + 1 * scale);
      ctx.stroke();

      // 8. Racing Dropbars & Wrap-around hood grip
      ctx.strokeStyle = '#0f172a'; // Carbon stem
      ctx.lineWidth = 3 * scale;
      ctx.beginPath();
      ctx.moveTo(headtubeX, headtubeY);
      ctx.lineTo(headtubeX, headtubeY - 3 * scale);
      ctx.stroke();

      ctx.strokeStyle = '#1e293b'; // Racing tape drops
      ctx.lineWidth = 3 * scale;
      ctx.beginPath();
      ctx.moveTo(headtubeX - 12 * scale, headtubeY + 1 * scale);
      ctx.quadraticCurveTo(headtubeX - 13 * scale, headtubeY - 3 * scale, headtubeX, headtubeY - 3 * scale);
      ctx.quadraticCurveTo(headtubeX + 13 * scale, headtubeY - 3 * scale, headtubeX + 12 * scale, headtubeY + 1 * scale);
      ctx.stroke();

      // Blue and red bar caps highlight
      ctx.fillStyle = '#60a5fa';
      ctx.fillRect(headtubeX - 13.5 * scale, headtubeY, 1.8 * scale, 2.6 * scale);
      ctx.fillStyle = '#f87171';
      ctx.fillRect(headtubeX + 11.7 * scale, headtubeY, 1.8 * scale, 2.6 * scale);


      // 9. Aerodynamic lightweight vents helmet & Wrap-around polarized sunglasses
      const headX = shouldersX + riderSway * 0.12;
      const headY = shouldersY - 10.5 * scale;

      // Neck and face support
      ctx.fillStyle = '#fee2e2';
      ctx.beginPath();
      ctx.arc(headX, headY, 5 * scale, 0, Math.PI * 2);
      ctx.fill();

      // Wind-cheating aerodynamic carbon helmet
      ctx.fillStyle = '#0f172a'; // sleek dark aero helmet
      ctx.beginPath();
      ctx.ellipse(headX, headY - 3 * scale, 6.8 * scale, 5 * scale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Ventilation channels (highly polished sports lines)
      ctx.strokeStyle = '#10b981'; // Green vents
      ctx.lineWidth = 1.2 * scale;
      ctx.beginPath();
      ctx.moveTo(headX - 4.5 * scale, headY - 4 * scale);
      ctx.lineTo(headX - 1 * scale, headY - 5.5 * scale);
      ctx.moveTo(headX + 4.5 * scale, headY - 4 * scale);
      ctx.lineTo(headX + 1 * scale, headY - 5.5 * scale);
      ctx.stroke();

      // Sleek polarized cycling glasses wrapping around high
      ctx.fillStyle = '#a855f7'; // reflective violet-polarized gradient visor lens
      ctx.beginPath();
      ctx.roundRect(headX - 4 * scale, headY - 1 * scale, 8 * scale, 2.4 * scale, 1);
      ctx.fill();
      
      ctx.fillStyle = '#ffffff'; // Glossy sunglasses lens shine
      ctx.globalAlpha = 0.5;
      ctx.fillRect(headX - 2.5 * scale, headY - 0.8 * scale, 1 * scale, 1 * scale);
      ctx.globalAlpha = 1.0;

      ctx.restore();
    };

    // Auto-resize canvas container
    const resizeCanvas = () => {
      const canvas = canvasRef.current;
      if (!canvas || !canvas.parentElement) return;
      canvas.width = canvas.parentElement.clientWidth;
      canvas.height = canvas.parentElement.clientHeight || 450;
      drawFrame();
    };

    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    animationFrameId = requestAnimationFrame(updateLoop);

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', resizeCanvas);
    };
  }, [locationId, speed, cadence, coins, decorations, pedalPhase]);

  return (
    <div className="relative w-full h-full bg-slate-950 flex flex-col overflow-hidden select-none">
      {/* Visual Canvas (No absolute floating textual hints for SPACE or simulator to keep HUD entirely clean) */}
      <div className="relative flex-1 w-full min-h-[380px] bg-slate-900">
        <canvas
          ref={canvasRef}
          className="block w-full h-full cursor-pointer touch-none"
          id="simulation_viewport_canvas"
        />
      </div>
    </div>
  );
};
