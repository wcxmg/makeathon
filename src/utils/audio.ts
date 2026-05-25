// Simple Web Audio API Sound Synthesizer for Retro Gym Sounds
class SoundController {
  private ctx: AudioContext | null = null;
  private isMuted: boolean = false;
  private windNode: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private noiseSource: AudioBufferSourceNode | null = null;

  init() {
    if (this.ctx) return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.setupWind();
      }
    } catch (e) {
      console.error('Audio initialization failed', e);
    }
  }

  setMute(muted: boolean) {
    this.isMuted = muted;
    if (this.ctx) {
      if (muted) {
        this.windGain?.gain.setValueAtTime(0, this.ctx.currentTime);
      } else {
        this.windGain?.gain.setValueAtTime(0.02, this.ctx.currentTime);
      }
    }
  }

  // Generate real-time procedural wind noise to simulate speed draft!
  private setupWind() {
    if (!this.ctx) return;
    try {
      const bufferSize = 2 * this.ctx.sampleRate;
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = Math.random() * 2 - 1;
      }

      this.noiseSource = this.ctx.createBufferSource();
      this.noiseSource.buffer = noiseBuffer;
      this.noiseSource.loop = true;

      this.windNode = this.ctx.createBiquadFilter();
      this.windNode.type = 'lowpass';
      this.windNode.frequency.setValueAtTime(150, this.ctx.currentTime);
      this.windNode.Q.setValueAtTime(3, this.ctx.currentTime);

      this.windGain = this.ctx.createGain();
      this.windGain.gain.setValueAtTime(this.isMuted ? 0 : 0.01, this.ctx.currentTime);

      this.noiseSource.connect(this.windNode);
      this.windNode.connect(this.windGain);
      this.windGain.connect(this.ctx.destination);

      this.noiseSource.start();
    } catch (err) {
      console.warn('Wind synth error', err);
    }
  }

  // Adjust wind sound pitch and gain according to speed (km/h)
  updateSpeedWind(speed: number) {
    if (this.isMuted || !this.ctx || !this.windNode || !this.windGain) return;
    
    const maxSpeed = 45; // km/h
    const speedRatio = Math.min(speed / maxSpeed, 1);
    
    // Wind gets louder and high-pass filtered as speed increases
    const targetFreq = 180 + speedRatio * 500; // 180Hz to 680Hz
    const targetVolume = 0.005 + speedRatio * 0.035; // quiet to breezy

    this.windNode.frequency.setTargetAtTime(targetFreq, this.ctx.currentTime, 0.4);
    this.windGain.gain.setTargetAtTime(targetVolume, this.ctx.currentTime, 0.4);
  }

  playClick() {
    if (this.isMuted || !this.ctx) return;
    this.init();
    
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1000, this.ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(300, this.ctx.currentTime + 0.05);
    
    gain.gain.setValueAtTime(0.08, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.05);
    
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + 0.06);
  }

  playPedalTick() {
    if (this.isMuted || !this.ctx) return;
    this.init();

    // A crisp, clean click sound indicating a full pedal rotation
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(400, this.ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(40, this.ctx.currentTime + 0.04);

    gain.gain.setValueAtTime(0.04, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.04);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + 0.05);
  }

  playCoinSound() {
    if (this.isMuted || !this.ctx) return;
    this.init();

    const t = this.ctx.currentTime;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(880, t); // A5
    osc1.frequency.setValueAtTime(1318.51, t + 0.08); // E6

    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(1760, t); // A6
    osc2.frequency.setValueAtTime(2637, t + 0.08); // E7

    gain.gain.setValueAtTime(0.06, t);
    gain.gain.exponentialRampToValueAtTime(0.005, t + 0.25);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(this.ctx.destination);

    osc1.start(t);
    osc2.start(t);
    osc1.stop(t + 0.26);
    osc2.stop(t + 0.26);
  }

  playLevelUpSound() {
    if (this.isMuted || !this.ctx) return;
    this.init();

    const t = this.ctx.currentTime;
    const frequencies = [261.63, 329.63, 392.00, 523.25, 659.25, 1046.50]; // C Major ascending arpeggio
    const duration = 0.08;

    frequencies.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + idx * duration);

      gain.gain.setValueAtTime(0.04, t + idx * duration);
      gain.gain.setTargetAtTime(0.001, t + idx * duration + 0.15, 0.04);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(t + idx * duration);
      osc.stop(t + idx * duration + 0.25);
    });
  }
}

export const sfx = new SoundController();
