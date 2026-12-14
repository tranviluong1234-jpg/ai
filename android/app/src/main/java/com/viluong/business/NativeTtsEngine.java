package com.viluong.business;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Log;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

public class NativeTtsEngine implements TextToSpeech.OnInitListener {
    public interface TtsEventListener {
        void onTtsEvent(String type, String utteranceId, int errorCode);
    }

    private static final String TAG = "ViLuongNativeTts";
    private static final int MAX_CHUNK_CHARS = 3000;

    private final Context appContext;
    private final AudioManager audioManager;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private TextToSpeech tts;
    private TtsEventListener eventListener;
    private AudioFocusRequest ttsFocusRequest;
    private AudioFocusRequest mediaFocusRequest;

    private volatile boolean ready = false;
    private volatile boolean initializing = false;
    private volatile boolean speakingActive = false;
    private volatile String activeBaseUtteranceId = null;
    private volatile String finalUtteranceId = null;
    private volatile int consecutiveErrors = 0;

    private String pendingText = null;
    private float pendingRate = 1.0f;
    private float pendingPitch = 1.0f;
    private float pendingVolume = 0.9f;
    private String pendingUtteranceId = null;

    private final AudioManager.OnAudioFocusChangeListener ttsFocusChangeListener = focusChange -> {
        if (focusChange == AudioManager.AUDIOFOCUS_LOSS) {
            String baseId = activeBaseUtteranceId != null ? activeBaseUtteranceId : "";
            stop();
            notifyListener("stopped", baseId, AudioManager.AUDIOFOCUS_LOSS);
        }
    };

    private final AudioManager.OnAudioFocusChangeListener mediaFocusChangeListener = focusChange -> {
        if (focusChange == AudioManager.AUDIOFOCUS_LOSS || focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
            notifyListener("media_focus_lost", "", focusChange);
        }
    };

    public NativeTtsEngine(Context context) {
        this.appContext = context.getApplicationContext();
        this.audioManager = (AudioManager) appContext.getSystemService(Context.AUDIO_SERVICE);
        // Post TTS binder creation slightly so first frame/Activity.onCreate never blocks or throws on cold start
        mainHandler.post(this::initTtsInstance);
    }

    public void setEventListener(TtsEventListener listener) {
        this.eventListener = listener;
    }

    private synchronized void initTtsInstance() {
        initializing = true;
        ready = false;
        try {
            this.tts = new TextToSpeech(appContext, this);
        } catch (Throwable t) {
            initializing = false;
            ready = false;
            Log.e(TAG, "Failed creating TextToSpeech instance", t);
        }
    }

    private synchronized void recreateTts() {
        try {
            if (tts != null) {
                tts.stop();
                tts.shutdown();
            }
        } catch (Throwable t) {
            Log.w(TAG, "Error tearing down previous TextToSpeech", t);
        }
        consecutiveErrors = 0;
        initTtsInstance();
    }

    @Override
    public void onInit(int status) {
        String textToSpeak = null;
        float r = 1.0f;
        float p = 1.0f;
        float v = 0.9f;
        String u = null;
        String notifyType = null;
        String notifyId = "";
        int notifyErr = 0;

        synchronized (this) {
            initializing = false;
            if (status == TextToSpeech.SUCCESS && tts != null) {
                try {
                    int res = tts.setLanguage(new Locale("vi", "VN"));
                    boolean ok = res != TextToSpeech.LANG_MISSING_DATA && res != TextToSpeech.LANG_NOT_SUPPORTED;
                    if (!ok) {
                        tts.setLanguage(Locale.getDefault());
                    } else {
                        try {
                            if (tts.getVoices() != null) {
                                for (android.speech.tts.Voice voice : tts.getVoices()) {
                                    if (voice != null && voice.getLocale() != null && "vi".equalsIgnoreCase(voice.getLocale().getLanguage()) && !voice.isNetworkConnectionRequired()) {
                                        tts.setVoice(voice);
                                        break;
                                    }
                                }
                            }
                        } catch (Throwable t) {
                            Log.w(TAG, "Optional offline Vietnamese voice selection skipped", t);
                        }
                    }
                    tts.setAudioAttributes(
                            new AudioAttributes.Builder()
                                    .setUsage(AudioAttributes.USAGE_ASSISTANCE_ACCESSIBILITY)
                                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                                    .build()
                    );
                    attachProgressListener();
                    ready = true;
                    consecutiveErrors = 0;
                    notifyType = "ready";

                    if (pendingText != null && !pendingText.trim().isEmpty()) {
                        textToSpeak = pendingText;
                        r = pendingRate;
                        p = pendingPitch;
                        v = pendingVolume;
                        u = pendingUtteranceId;
                        pendingText = null;
                        pendingUtteranceId = null;
                    }
                } catch (Throwable t) {
                    ready = false;
                    Log.e(TAG, "TTS configuration failed inside onInit", t);
                    notifyType = "error";
                    notifyId = pendingUtteranceId != null ? pendingUtteranceId : "";
                    notifyErr = TextToSpeech.ERROR;
                }
            } else {
                ready = false;
                Log.w(TAG, "TTS initialization returned non-success status: " + status);
                notifyType = "error";
                notifyId = pendingUtteranceId != null ? pendingUtteranceId : "";
                notifyErr = status;
            }
        }

        if (notifyType != null) {
            notifyListener(notifyType, notifyId, notifyErr);
        }
        if (textToSpeak != null) {
            speak(textToSpeak, r, p, v, u);
        }
    }

    private static String extractBaseUtteranceId(String chunkUtteranceId) {
        if (chunkUtteranceId == null) return "";
        int lastSep = chunkUtteranceId.lastIndexOf("__chunk_");
        return lastSep > 0 ? chunkUtteranceId.substring(0, lastSep) : chunkUtteranceId;
    }

    private void attachProgressListener() {
        if (tts == null) return;
        tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override
            public void onStart(String utteranceId) {
                speakingActive = true;
                notifyListener("start", extractBaseUtteranceId(utteranceId), 0);
            }

            @Override
            public void onDone(String utteranceId) {
                consecutiveErrors = 0;
                if (finalUtteranceId != null && finalUtteranceId.equals(utteranceId)) {
                    String baseId = extractBaseUtteranceId(utteranceId);
                    speakingActive = false;
                    finalUtteranceId = null;
                    activeBaseUtteranceId = null;
                    abandonTtsAudioFocus();
                    notifyListener("done", baseId, 0);
                }
            }

            @Override
            public void onError(String utteranceId) {
                handleTtsError(utteranceId, -1);
            }

            @Override
            public void onError(String utteranceId, int errorCode) {
                handleTtsError(utteranceId, errorCode);
            }

            @Override
            public void onStop(String utteranceId, boolean interrupted) {
                String baseId = extractBaseUtteranceId(utteranceId);
                if (finalUtteranceId != null && finalUtteranceId.equals(utteranceId)) {
                    speakingActive = false;
                    finalUtteranceId = null;
                    activeBaseUtteranceId = null;
                    abandonTtsAudioFocus();
                }
                notifyListener("stopped", baseId, 0);
            }
        });
    }

    private void handleTtsError(String utteranceId, int errorCode) {
        String baseId = extractBaseUtteranceId(utteranceId);
        speakingActive = false;
        finalUtteranceId = null;
        activeBaseUtteranceId = null;
        abandonTtsAudioFocus();
        consecutiveErrors++;
        notifyListener("error", baseId, errorCode);
        if (consecutiveErrors >= 2) {
            mainHandler.post(this::recreateTts);
        }
    }

    public void speak(String text, float rate, float pitch, float volume) {
        speak(text, rate, pitch, volume, null);
    }

    public synchronized void speak(String text, float rate, float pitch, float volume, String customUtteranceId) {
        if (text == null || text.trim().isEmpty()) return;

        String baseId = (customUtteranceId != null && !customUtteranceId.trim().isEmpty())
                ? customUtteranceId.trim()
                : ("VL_" + System.currentTimeMillis());

        if (!ready || tts == null) {
            pendingText = text;
            pendingRate = rate;
            pendingPitch = pitch;
            pendingVolume = volume;
            pendingUtteranceId = baseId;
            if (!initializing) {
                mainHandler.post(this::recreateTts);
            }
            return;
        }

        try {
            requestTtsAudioFocus();

            tts.setSpeechRate(Math.max(0.5f, Math.min(2.0f, rate)));
            tts.setPitch(Math.max(0.5f, Math.min(2.0f, pitch)));
            Bundle params = new Bundle();
            params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, Math.max(0f, Math.min(1f, volume)));

            List<String> chunks = splitForTts(text.trim(), MAX_CHUNK_CHARS);
            activeBaseUtteranceId = baseId;
            finalUtteranceId = baseId + "__chunk_" + (chunks.size() - 1);
            speakingActive = true;

            for (int i = 0; i < chunks.size(); i++) {
                String uttId = baseId + "__chunk_" + i;
                int queueMode = (i == 0) ? TextToSpeech.QUEUE_FLUSH : TextToSpeech.QUEUE_ADD;
                int res = tts.speak(chunks.get(i), queueMode, params, uttId);
                if (res == TextToSpeech.ERROR) {
                    handleTtsError(uttId, TextToSpeech.ERROR);
                    break;
                }
            }
        } catch (Throwable t) {
            Log.e(TAG, "speak() threw exception", t);
            handleTtsError(baseId, TextToSpeech.ERROR);
        }
    }

    public boolean isSpeaking() {
        TextToSpeech localTts;
        synchronized (this) {
            localTts = this.tts;
        }
        try {
            return speakingActive || (localTts != null && localTts.isSpeaking());
        } catch (Throwable t) {
            return speakingActive;
        }
    }

    public synchronized void stop() {
        pendingText = null;
        pendingUtteranceId = null;
        finalUtteranceId = null;
        activeBaseUtteranceId = null;
        speakingActive = false;
        if (tts != null) {
            try {
                tts.stop();
            } catch (Throwable t) {
                Log.w(TAG, "tts.stop() failed", t);
            }
        }
        abandonTtsAudioFocus();
    }

    public synchronized void shutdown() {
        stop();
        abandonMediaAudioFocus();
        if (tts != null) {
            try {
                tts.shutdown();
            } catch (Throwable t) {
                Log.w(TAG, "tts.shutdown() failed", t);
            }
            tts = null;
        }
        ready = false;
    }

    public boolean requestMediaAudioFocus() {
        if (audioManager == null) return true;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (mediaFocusRequest == null) {
                    mediaFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                            .setAudioAttributes(new AudioAttributes.Builder()
                                    .setUsage(AudioAttributes.USAGE_MEDIA)
                                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                                    .build())
                            .setOnAudioFocusChangeListener(mediaFocusChangeListener, mainHandler)
                            .build();
                }
                return audioManager.requestAudioFocus(mediaFocusRequest) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
            } else {
                return audioManager.requestAudioFocus(
                        mediaFocusChangeListener,
                        AudioManager.STREAM_MUSIC,
                        AudioManager.AUDIOFOCUS_GAIN
                ) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
            }
        } catch (Throwable t) {
            Log.e(TAG, "requestMediaAudioFocus failed", t);
            return true;
        }
    }

    public void abandonMediaAudioFocus() {
        if (audioManager == null) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && mediaFocusRequest != null) {
                audioManager.abandonAudioFocusRequest(mediaFocusRequest);
            } else {
                audioManager.abandonAudioFocus(mediaFocusChangeListener);
            }
        } catch (Throwable t) {
            Log.w(TAG, "abandonMediaAudioFocus failed", t);
        }
    }

    private void requestTtsAudioFocus() {
        if (audioManager == null) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (ttsFocusRequest == null) {
                    ttsFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                            .setAudioAttributes(new AudioAttributes.Builder()
                                    .setUsage(AudioAttributes.USAGE_ASSISTANCE_ACCESSIBILITY)
                                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                                    .build())
                            .setWillPauseWhenDucked(false)
                            .setOnAudioFocusChangeListener(ttsFocusChangeListener, mainHandler)
                            .build();
                }
                audioManager.requestAudioFocus(ttsFocusRequest);
            } else {
                audioManager.requestAudioFocus(
                        ttsFocusChangeListener,
                        AudioManager.STREAM_MUSIC,
                        AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK
                );
            }
        } catch (Throwable t) {
            Log.e(TAG, "requestTtsAudioFocus failed", t);
        }
    }

    private void abandonTtsAudioFocus() {
        if (audioManager == null) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && ttsFocusRequest != null) {
                audioManager.abandonAudioFocusRequest(ttsFocusRequest);
            } else {
                audioManager.abandonAudioFocus(ttsFocusChangeListener);
            }
        } catch (Throwable t) {
            Log.w(TAG, "abandonTtsAudioFocus failed", t);
        }
    }

    private void notifyListener(String type, String utteranceId, int errorCode) {
        TtsEventListener listener = this.eventListener;
        if (listener != null) {
            listener.onTtsEvent(type, utteranceId != null ? utteranceId : "", errorCode);
        }
    }

    private static List<String> splitForTts(String input, int maxLen) {
        List<String> out = new ArrayList<>();
        String remaining = input.trim();
        while (remaining.length() > maxLen) {
            int splitIdx = -1;
            for (int i = maxLen; i >= Math.max(200, maxLen / 2); i--) {
                char ch = remaining.charAt(i - 1);
                if (ch == '.' || ch == '!' || ch == '?' || ch == ';' || ch == '\n') {
                    splitIdx = i;
                    break;
                }
            }
            if (splitIdx == -1) {
                for (int i = maxLen; i >= Math.max(200, maxLen / 2); i--) {
                    if (Character.isWhitespace(remaining.charAt(i - 1))) {
                        splitIdx = i;
                        break;
                    }
                }
            }
            if (splitIdx == -1) {
                splitIdx = maxLen;
            }
            String part = remaining.substring(0, splitIdx).trim();
            if (!part.isEmpty()) out.add(part);
            remaining = remaining.substring(splitIdx).trim();
        }
        if (!remaining.isEmpty()) {
            out.add(remaining);
        }
        if (out.isEmpty()) {
            out.add(input);
        }
        return out;
    }
}
