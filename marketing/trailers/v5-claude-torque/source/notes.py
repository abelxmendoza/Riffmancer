import librosa, numpy as np, json, sys
A=sys.argv[1]
segs=[('postpunk',19.25,3.2),('dnb',10.75,4.2)]
out={'kick':[],'bass':[],'guitar':[],'bpm':[]}
off=0.0
for name,s,d in segs:
    y,sr=librosa.load(f'{A}/{name}.wav',sr=22050,offset=s-2.2,duration=d+4.4,mono=True)
    pre=2.2
    tempo,_=librosa.beat.beat_track(y=y,sr=sr); out['bpm'].append(float(np.atleast_1d(tempo)[0]))
    # kick envelope
    lo=librosa.effects.preemphasis(y,coef=-0.97)
    S=np.abs(librosa.stft(y,n_fft=2048,hop_length=int(sr/30)))
    freqs=librosa.fft_frequencies(sr=sr,n_fft=2048)
    lowE=S[freqs<120].sum(0); flux=np.maximum(0,np.diff(lowE,prepend=lowE[0]))
    flux=flux/ (np.percentile(flux,99)+1e-9)
    env=np.zeros_like(flux); v=0
    for i,f in enumerate(flux): v=max(f,v*0.8); env[i]=min(1,v)
    f0=int(pre*30); out['kick']+= [round(float(x),3) for x in env[f0:f0+int(d*30)]]
    bands={'bass':(30,300,'E1','C3')} if name=='postpunk' else {'guitar':(150,2000,'E2','E5')}
    for part,(lo_hz,hi_hz,fmin,fmax) in bands.items():
        yh=librosa.effects.harmonic(y)
        Y=librosa.stft(yh); fr=librosa.fft_frequencies(sr=sr)
        Y[(fr<lo_hz)|(fr>hi_hz)]=0; yb=librosa.istft(Y,length=len(y))
        on=librosa.onset.onset_detect(y=yb,sr=sr,units='time',backtrack=False,delta=0.08)
        f0s,vf,_=librosa.pyin(yb,fmin=librosa.note_to_hz(fmin),fmax=librosa.note_to_hz(fmax),sr=sr,hop_length=256)
        times=librosa.times_like(f0s,sr=sr,hop_length=256)
        last=None
        for t in on:
            if t<pre-2.0 or t>pre+d+2.0: continue
            i=np.searchsorted(times,t+0.04); w=f0s[i:i+6]; w=w[~np.isnan(w)]
            if len(w): midi=int(round(librosa.hz_to_midi(np.median(w)))); last=midi
            elif last is not None: midi=last
            else: continue
            out[part].append({'t':round(off+t-pre,3),'midi':midi})
    off+=d
print(json.dumps({k:(len(v) if isinstance(v,list) else v) for k,v in out.items()}), out['bpm'])
open(sys.argv[2],'w').write('window.SONG_DATA='+json.dumps(out)+';')
