package app.kwenta.android;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Plugins written for Kwenta itself (the Capacitor ones are registered automatically).
        registerPlugin(KwentaLivePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
