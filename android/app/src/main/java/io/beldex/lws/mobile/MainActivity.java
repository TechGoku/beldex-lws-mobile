package io.beldex.lws.mobile;

import android.os.Bundle;
import android.view.WindowManager;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Protect the window before anything is drawn: no screenshots, no
        // screen recording, blank card in the recent-apps switcher. The web
        // layer switches this off again only if the user disabled it in
        // Settings > Security (see ScreenGuardPlugin / screenGuard.ts).
        getWindow().setFlags(
                WindowManager.LayoutParams.FLAG_SECURE,
                WindowManager.LayoutParams.FLAG_SECURE);
        registerPlugin(AppProxyPlugin.class);
        registerPlugin(ScreenGuardPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
