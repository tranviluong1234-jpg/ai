package com.viluong.business;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.ContactsContract;
import android.provider.Settings;
import android.util.Log;
import android.view.WindowManager;
import android.webkit.WebView;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.BridgeActivity;

import org.json.JSONObject;

import java.util.Set;

public class MainActivity extends BridgeActivity {
    private static final String TAG = "ViLuongMainActivity";
    static final int REQ_BLUETOOTH_PERMISSION = 9002;

    private NativeTtsEngine ttsEngine;
    private ViLuongBridge viLuongBridge;
    private boolean bluetoothReceiverRegistered = false;

    private final ActivityResultLauncher<Intent> contactPickerLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> {
                JSONObject payload = new JSONObject();
                try {
                    if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null && result.getData().getData() != null) {
                        Uri contactUri = result.getData().getData();
                        String[] projection = new String[]{
                                ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                                ContactsContract.CommonDataKinds.Phone.NUMBER
                        };
                        try (Cursor cursor = getContentResolver().query(contactUri, projection, null, null, null)) {
                            if (cursor != null && cursor.moveToFirst()) {
                                String name = cursor.getString(0);
                                String phone = cursor.getString(1);
                                payload.put("name", name != null ? name : "");
                                payload.put("phone", phone != null ? phone.replaceAll("[^0-9+]", "") : "");
                            } else {
                                payload.put("cancelled", true);
                            }
                        }
                    } else {
                        payload.put("cancelled", true);
                    }
                } catch (Exception e) {
                    Log.e(TAG, "contactPickerLauncher failed", e);
                    try {
                        payload.put("cancelled", true);
                    } catch (Exception ignored) {
                    }
                }
                dispatchWebEvent("viluong-contact-picked", payload.toString());
            }
    );

    private final ActivityResultLauncher<Intent> bluetoothEnableLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> emitBluetoothStateToWeb()
    );

    private final BroadcastReceiver bluetoothStateReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent != null && BluetoothAdapter.ACTION_STATE_CHANGED.equals(intent.getAction())) {
                emitBluetoothStateToWeb();
            }
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        try {
            getSharedPreferences("viluong_boot_diag", MODE_PRIVATE)
                    .edit()
                    .putLong("last_create_ts", System.currentTimeMillis())
                    .apply();
        } catch (Throwable ignored) {
        }

        try {
            ttsEngine = new NativeTtsEngine(this);
        } catch (Throwable t) {
            Log.e(TAG, "Failed to initialize NativeTtsEngine during onCreate", t);
        }

        try {
            if (getBridge() != null && getBridge().getWebView() != null) {
                WebView webView = getBridge().getWebView();
                viLuongBridge = new ViLuongBridge(this, ttsEngine);
                webView.addJavascriptInterface(viLuongBridge, "ViLuongBridge");

                if (ttsEngine != null) {
                    ttsEngine.setEventListener((type, utteranceId, errorCode) -> {
                        try {
                            JSONObject evt = new JSONObject();
                            evt.put("type", type);
                            evt.put("utteranceId", utteranceId != null ? utteranceId : "");
                            evt.put("errorCode", errorCode);
                            dispatchWebEvent("viluong-tts-event", evt.toString());
                        } catch (Exception e) {
                            Log.e(TAG, "Failed dispatching TTS event", e);
                        }
                    });
                }

                ViLuongNotificationListenerService.setCallback(jsonPayload ->
                        dispatchWebEvent("viluong-native-notification", jsonPayload)
                );
            } else {
                Log.w(TAG, "Capacitor Bridge WebView not available during onCreate");
            }
        } catch (Throwable t) {
            Log.e(TAG, "Failed attaching WebView bridge & listeners", t);
        }

        try {
            IntentFilter filter = new IntentFilter(BluetoothAdapter.ACTION_STATE_CHANGED);
            ContextCompat.registerReceiver(this, bluetoothStateReceiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED);
            bluetoothReceiverRegistered = true;
        } catch (Throwable t) {
            Log.e(TAG, "Failed registering bluetoothStateReceiver", t);
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        emitBluetoothStateToWeb();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        emitBluetoothStateToWeb();
        if (requestCode == REQ_BLUETOOTH_PERMISSION) {
            if (hasBluetoothConnectPermission()) {
                BluetoothAdapter adapter = safeGetBluetoothAdapter();
                if (adapter != null && !adapter.isEnabled()) {
                    launchBluetoothEnablePrompt();
                }
            }
        }
    }

    public void dispatchWebEvent(String eventName, String jsonPayload) {
        if (isFinishing() || isDestroyed()) return;
        if (getBridge() == null || getBridge().getWebView() == null) return;
        WebView webView = getBridge().getWebView();
        String quotedEvent = JSONObject.quote(eventName != null ? eventName : "viluong-event");
        String quotedPayload = JSONObject.quote(jsonPayload != null ? jsonPayload : "{}");
        runOnUiThread(() -> {
            if (isFinishing() || isDestroyed()) return;
            try {
                webView.evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent(" + quotedEvent + ", { detail: JSON.parse(" + quotedPayload + ") }));",
                        null
                );
            } catch (Throwable t) {
                Log.e(TAG, "evaluateJavascript failed for " + eventName, t);
            }
        });
    }

    private BluetoothAdapter safeGetBluetoothAdapter() {
        try {
            return BluetoothAdapter.getDefaultAdapter();
        } catch (Throwable t) {
            Log.e(TAG, "BluetoothAdapter.getDefaultAdapter failed", t);
            return null;
        }
    }

    public boolean hasBluetoothConnectPermission() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            return true;
        }
        return ContextCompat.checkSelfPermission(this, Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED;
    }

    @SuppressLint("MissingPermission")
    public String buildBluetoothStatusJson() {
        JSONObject out = new JSONObject();
        try {
            BluetoothAdapter adapter = safeGetBluetoothAdapter();
            if (adapter == null) {
                out.put("supported", false);
                out.put("systemEnabled", false);
                out.put("permissionGranted", false);
                out.put("connected", false);
                out.put("deviceName", "");
                out.put("detail", "Thiết bị không hỗ trợ Bluetooth.");
                return out.toString();
            }

            boolean permGranted = hasBluetoothConnectPermission();
            boolean systemEnabled = false;
            int stateCode = BluetoothAdapter.STATE_OFF;
            try {
                systemEnabled = adapter.isEnabled();
                stateCode = adapter.getState();
            } catch (SecurityException se) {
                Log.w(TAG, "Bluetooth state read denied without BLUETOOTH_CONNECT", se);
            }

            String deviceName = "";
            boolean connected = false;
            if (systemEnabled && permGranted) {
                try {
                    Set<BluetoothDevice> bonded = adapter.getBondedDevices();
                    if (bonded != null && !bonded.isEmpty()) {
                        BluetoothDevice first = bonded.iterator().next();
                        connected = true;
                        deviceName = first.getName() != null ? first.getName() : first.getAddress();
                    }
                } catch (SecurityException se) {
                    Log.w(TAG, "getBondedDevices denied", se);
                }
            }

            String detail;
            if (!permGranted) {
                detail = "Chưa cấp quyền Thiết bị ở gần (Bluetooth) cho Vĩ Lương Business.";
            } else if (!systemEnabled) {
                detail = "Bluetooth hệ thống đang TẮT — gạt công tắc để bật.";
            } else if (connected) {
                detail = "Bluetooth đang BẬT · Sẵn sàng máy in: " + deviceName;
            } else {
                detail = "Bluetooth đang BẬT · Chưa ghép nối máy in nhiệt.";
            }

            out.put("supported", true);
            out.put("systemEnabled", systemEnabled);
            out.put("permissionGranted", permGranted);
            out.put("connected", connected);
            out.put("deviceName", deviceName);
            out.put("stateCode", stateCode);
            out.put("detail", detail);
        } catch (Throwable t) {
            Log.e(TAG, "buildBluetoothStatusJson failed", t);
        }
        return out.toString();
    }

    public void emitBluetoothStateToWeb() {
        dispatchWebEvent("viluong-bluetooth-state", buildBluetoothStatusJson());
    }

    public void requestBluetoothPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            ActivityCompat.requestPermissions(
                    this,
                    new String[]{Manifest.permission.BLUETOOTH_CONNECT, Manifest.permission.BLUETOOTH_SCAN},
                    REQ_BLUETOOTH_PERMISSION
            );
        }
    }

    @SuppressLint("MissingPermission")
    public void launchBluetoothEnablePrompt() {
        try {
            if (!hasBluetoothConnectPermission()) {
                requestBluetoothPermission();
                return;
            }
            Intent enableIntent = new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE);
            bluetoothEnableLauncher.launch(enableIntent);
        } catch (Throwable t) {
            Log.e(TAG, "ACTION_REQUEST_ENABLE failed, opening Quick Settings panel", t);
            openBluetoothQuickPanel();
        }
    }

    public void openBluetoothQuickPanel() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                Intent panelIntent = new Intent(Settings.Panel.ACTION_BLUETOOTH);
                startActivity(panelIntent);
                return;
            }
            Intent settingsIntent = new Intent(Settings.ACTION_BLUETOOTH_SETTINGS);
            settingsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(settingsIntent);
        } catch (Throwable t) {
            Log.e(TAG, "openBluetoothQuickPanel failed", t);
            try {
                Intent fallback = new Intent(Settings.ACTION_BLUETOOTH_SETTINGS);
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(fallback);
            } catch (Throwable ignored) {
            }
        }
    }

    public void setLockScreenAssistantMode(boolean enabled) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
                setShowWhenLocked(enabled);
                setTurnScreenOn(enabled);
            }
            if (enabled) {
                getWindow().addFlags(
                        WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                                | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
                                | WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                );
            } else {
                getWindow().clearFlags(
                        WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                                | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
                                | WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                );
            }
        } catch (Throwable t) {
            Log.e(TAG, "setLockScreenAssistantMode failed", t);
        }
    }

    public void startAssistantForegroundService() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            Log.w(TAG, "Skipping AssistantForegroundService start because RECORD_AUDIO permission is not granted yet");
            return;
        }
        try {
            Intent intent = new Intent(this, AssistantForegroundService.class);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ContextCompat.startForegroundService(this, intent);
            } else {
                startService(intent);
            }
        } catch (IllegalStateException | SecurityException e) {
            Log.w(TAG, "Foreground service start deferred/blocked by Android OS policy", e);
        } catch (Throwable t) {
            Log.e(TAG, "startAssistantForegroundService failed", t);
        }
    }

    public void stopAssistantForegroundService() {
        try {
            stopService(new Intent(this, AssistantForegroundService.class));
        } catch (Throwable t) {
            Log.e(TAG, "stopAssistantForegroundService failed", t);
        }
    }

    public void launchNativeContactPicker() {
        try {
            Intent intent = new Intent(Intent.ACTION_PICK, ContactsContract.CommonDataKinds.Phone.CONTENT_URI);
            contactPickerLauncher.launch(intent);
        } catch (Exception e) {
            Log.e(TAG, "launchNativeContactPicker failed", e);
            dispatchWebEvent("viluong-contact-picked", "{\"cancelled\":true}");
        }
    }

    @Override
    public void onDestroy() {
        ViLuongNotificationListenerService.setCallback(null);
        if (bluetoothReceiverRegistered) {
            try {
                unregisterReceiver(bluetoothStateReceiver);
            } catch (Exception e) {
                Log.e(TAG, "Failed unregistering bluetoothStateReceiver", e);
            }
            bluetoothReceiverRegistered = false;
        }
        if (viLuongBridge != null) {
            viLuongBridge.shutdown();
            viLuongBridge = null;
        }
        if (ttsEngine != null) {
            ttsEngine.setEventListener(null);
            ttsEngine.shutdown();
        }
        super.onDestroy();
    }
}
