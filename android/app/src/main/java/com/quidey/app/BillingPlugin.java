package com.quidey.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;

import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.PurchasesUpdatedListener;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Quidey Pro and Quidey Max in the app through Google Play Billing (features/pro/pro.js). Each tier is
 * a subscription product (quidey_pro, quidey_max) with the base plans "monthly" and "yearly"; Google
 * Play shows the prices in the person's currency. Every method takes the product it is about, nothing
 * here is tied to one product ("quidey_pro" is only the fallback when none is given). The purchase
 * token goes to the server, which checks and acknowledges it with Google (backend utils/billing.js),
 * so nothing is unlocked here on the phone alone.
 *
 * getCapabilities() -> { replace: true }: purchase honours oldPurchaseToken (false when this phone's Google
 *   Play can't update subscriptions; rejected when Play isn't there)
 * getPlans({ productId }) -> { plans: [{ basePlanId, price, priceMicros, currency, offerToken }] }
 * purchase({ productId, offerToken, accountId, oldPurchaseToken? }) -> { purchaseToken } | {} (closed) | { pending: true }
 *   with oldPurchaseToken: replaces that running subscription (Pro -> Max) instead of buying beside it,
 *   upgraded at once, the prorated price difference charged now, the billing date kept (CHARGE_PRORATED_PRICE)
 * restore({ productId }) -> { purchases: [{ purchaseToken, purchaseTime }] } (purchaseTime in ms)
 * manage({ productId }): Google Play's page of my subscriptions
 */
@CapacitorPlugin(name = "QuideyBilling")
public class BillingPlugin extends Plugin implements PurchasesUpdatedListener {

    // how long a connection to Google Play may take before the calls waiting for it are told it isn't there
    private static final long CONNECT_TIMEOUT_MS = 15000;

    // replaced after a connection attempt timed out (a client stuck while connecting can't connect again)
    private volatile BillingClient client;
    private final Map<String, ProductDetails> products = new HashMap<>();
    private final Handler main = new Handler(Looper.getMainLooper());
    // the connection attempt going on: its number, whether it still runs, and the calls waiting for it.
    // Guarded by `lock`: plugin methods come on Capacitor's thread, Play's callbacks and the timeout on the
    // main thread. Every callback and the timeout carry their attempt's number, so one of an earlier
    // attempt (a late setup result, a stray disconnect) never touches the waiters of a newer one.
    private final Object lock = new Object();
    private final List<Waiting> waiting = new ArrayList<>();
    private int attempt;
    private boolean connecting;
    private PluginCall purchaseCall;
    private String purchaseProduct;

    @Override
    public void load() {
        client = newClient();
    }

    private BillingClient newClient() {
        return BillingClient.newBuilder(getContext())
            .setListener(this)
            .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .build();
    }

    /**
     * Runs `ready` once connected to Google Play; rejects the call when Play isn't there. Calls that come
     * while a connection is being made wait for that one (the web side asks for both products' plans and
     * the capabilities at once; a second startConnection while connecting would fail at once). A connection
     * that hasn't answered after CONNECT_TIMEOUT_MS rejects its waiters (UNAVAILABLE) and the stuck client
     * is replaced, so the next call connects afresh.
     */
    private void connected(PluginCall call, Runnable ready) {
        if (client.isReady()) {
            runReady(call, ready);
            return;
        }
        final int id;
        final BillingClient starting;
        synchronized (lock) {
            waiting.add(new Waiting(call, ready));
            if (connecting) return;
            connecting = true;
            id = ++attempt;
            starting = client;
        }
        main.postDelayed(() -> timedOut(id), CONNECT_TIMEOUT_MS);
        starting.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(BillingResult result) {
                List<Waiting> list = takeWaiting(id);
                if (list == null) return; // this attempt already timed out, or ended before
                boolean ok = result.getResponseCode() == BillingClient.BillingResponseCode.OK;
                for (Waiting next : list) {
                    if (ok) runReady(next.call, next.ready);
                    else next.call.reject("Google Play Billing unavailable: " + result.getDebugMessage(), "UNAVAILABLE");
                }
            }

            @Override
            public void onBillingServiceDisconnected() {
                // whoever still waits for this attempt is told; the next call connects again
                List<Waiting> list = takeWaiting(id);
                if (list == null) return;
                for (Waiting next : list) next.call.reject("Google Play Billing disconnected", "UNAVAILABLE");
            }
        });
    }

    /** The waiters of attempt `id`, ending it; null when that attempt isn't the one going on (any more). */
    private List<Waiting> takeWaiting(int id) {
        synchronized (lock) {
            if (id != attempt || !connecting) return null;
            List<Waiting> list = new ArrayList<>(waiting);
            waiting.clear();
            connecting = false;
            return list;
        }
    }

    /** On the main thread: attempt `id` hasn't answered in time. */
    private void timedOut(int id) {
        List<Waiting> list;
        BillingClient stuck;
        synchronized (lock) {
            list = takeWaiting(id);
            if (list == null) return; // it answered
            // a client still connecting answers a new startConnection with an error at once, so it is
            // closed and a new one takes its place; its late callbacks find their attempt over
            stuck = client;
            client = newClient();
        }
        try {
            stuck.endConnection();
        } catch (RuntimeException ignored) {
            // it is dropped either way
        }
        for (Waiting next : list) next.call.reject("Google Play Billing did not answer", "UNAVAILABLE");
        // a purchase still open on the closed client never hears back from it: it is released (a purchase
        // that did go through reaches the server anyway: restore on the next start, Google's notification)
        PluginCall open = purchaseCall;
        if (open != null) {
            purchaseCall = null;
            purchaseProduct = null;
            open.setKeepAlive(false);
            open.reject("Google Play Billing did not answer", "UNAVAILABLE");
        }
    }

    /** Runs one call's work; if it throws, that call is rejected and nothing else is held up. */
    private void runReady(PluginCall call, Runnable ready) {
        try {
            ready.run();
        } catch (RuntimeException error) {
            if (purchaseCall == call) {
                purchaseCall = null;
                purchaseProduct = null;
                call.setKeepAlive(false);
            }
            call.reject("Google Play Billing failed: " + error.getMessage(), "FAILED");
        }
    }

    private static final class Waiting {
        final PluginCall call;
        final Runnable ready;

        Waiting(PluginCall call, Runnable ready) {
            this.call = call;
            this.ready = ready;
        }
    }

    @PluginMethod
    public void getPlans(PluginCall call) {
        String productId = call.getString("productId", "quidey_pro");
        connected(call, () -> {
            QueryProductDetailsParams params = QueryProductDetailsParams.newBuilder()
                .setProductList(Collections.singletonList(
                    QueryProductDetailsParams.Product.newBuilder()
                        .setProductId(productId)
                        .setProductType(BillingClient.ProductType.SUBS)
                        .build()))
                .build();
            client.queryProductDetailsAsync(params, (result, details) -> {
                if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                    call.reject(result.getDebugMessage(), "FAILED");
                    return;
                }
                JSArray plans = new JSArray();
                for (ProductDetails product : details.getProductDetailsList()) {
                    products.put(product.getProductId(), product);
                    List<ProductDetails.SubscriptionOfferDetails> offers = product.getSubscriptionOfferDetails();
                    if (offers == null) continue;
                    for (ProductDetails.SubscriptionOfferDetails offer : offers) {
                        // the base plans themselves, not promotional offers on top of them
                        if (offer.getOfferId() != null) continue;
                        List<ProductDetails.PricingPhase> phases = offer.getPricingPhases().getPricingPhaseList();
                        if (phases.isEmpty()) continue;
                        ProductDetails.PricingPhase price = phases.get(phases.size() - 1);
                        JSObject plan = new JSObject();
                        plan.put("basePlanId", offer.getBasePlanId());
                        plan.put("price", price.getFormattedPrice());
                        plan.put("priceMicros", price.getPriceAmountMicros());
                        plan.put("currency", price.getPriceCurrencyCode());
                        plan.put("offerToken", offer.getOfferToken());
                        plans.put(plan);
                    }
                }
                JSObject answer = new JSObject();
                answer.put("plans", plans);
                call.resolve(answer);
            });
        });
    }

    @PluginMethod
    public void getCapabilities(PluginCall call) {
        // replacing needs Google Play's subscription updates (every current Play Store has them)
        connected(call, () -> {
            BillingResult update = client.isFeatureSupported(BillingClient.FeatureType.SUBSCRIPTIONS_UPDATE);
            JSObject answer = new JSObject();
            answer.put("replace", update.getResponseCode() == BillingClient.BillingResponseCode.OK);
            call.resolve(answer);
        });
    }

    @PluginMethod
    public void purchase(PluginCall call) {
        String productId = call.getString("productId", "quidey_pro");
        String offerToken = call.getString("offerToken");
        String accountId = call.getString("accountId");
        // the running subscription this purchase replaces (Pro -> Max); asked for but empty is refused, never
        // bought as a plain purchase, which would charge the new one beside the old
        boolean replacing = call.getData().has("oldPurchaseToken");
        String oldPurchaseToken = call.getString("oldPurchaseToken");
        if (replacing && (oldPurchaseToken == null || oldPurchaseToken.trim().isEmpty())) {
            call.reject("oldPurchaseToken is empty", "INVALID");
            return;
        }
        ProductDetails product = products.get(productId);
        if (product == null || offerToken == null) {
            call.reject("Load the plans first", "INVALID");
            return;
        }
        connected(call, () -> {
            BillingFlowParams params;
            try {
                BillingFlowParams.Builder flow = BillingFlowParams.newBuilder()
                    .setProductDetailsParamsList(Collections.singletonList(
                        BillingFlowParams.ProductDetailsParams.newBuilder()
                            .setProductDetails(product)
                            .setOfferToken(offerToken)
                            .build()));
                // binds the purchase to the Quidey account (a hash of its id, see the backend)
                if (accountId != null && !accountId.isEmpty()) flow.setObfuscatedAccountId(accountId);
                if (replacing) {
                    // An upgrade: the new plan starts at once, the price difference for the time left of the old
                    // one is charged now, and the new price is charged from the old plan's next billing date on
                    // (Play's docs: "billing cycle remains the same"). CHARGE_PRORATED_PRICE only works when the price per unit of time
                    // goes up, which holds for every Pro -> Max pair (Max yearly 49 € = 4,08 €/month > Pro
                    // monthly 2,99 €). The per-product replacement params of Billing 8.1+ would also need the old
                    // product id; the replacement mode here (deprecated since 8.1, still honoured) does not.
                    flow.setSubscriptionUpdateParams(
                        BillingFlowParams.SubscriptionUpdateParams.newBuilder()
                            .setOldPurchaseToken(oldPurchaseToken)
                            .setSubscriptionReplacementMode(
                                BillingFlowParams.SubscriptionUpdateParams.ReplacementMode.CHARGE_PRORATED_PRICE)
                            .build());
                }
                params = flow.build();
            } catch (RuntimeException error) {
                call.reject("Invalid purchase: " + error.getMessage(), "INVALID");
                return;
            }
            call.setKeepAlive(true);
            purchaseCall = call;
            purchaseProduct = productId;
            BillingResult result = client.launchBillingFlow(getActivity(), params);
            if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                finishPurchase(null, result);
            }
        });
    }

    @Override
    public void onPurchasesUpdated(BillingResult result, List<Purchase> purchases) {
        Purchase bought = null;
        if (result.getResponseCode() == BillingClient.BillingResponseCode.OK && purchases != null) {
            for (Purchase purchase : purchases) {
                if (purchaseProduct == null || purchase.getProducts().contains(purchaseProduct)) bought = purchase;
            }
        }
        finishPurchase(bought, result);
    }

    private void finishPurchase(Purchase purchase, BillingResult result) {
        PluginCall call = purchaseCall;
        purchaseCall = null;
        purchaseProduct = null;
        if (call == null) return;
        call.setKeepAlive(false);
        JSObject answer = new JSObject();
        int code = result.getResponseCode();
        if (purchase != null && purchase.getPurchaseState() == Purchase.PurchaseState.PURCHASED) {
            answer.put("purchaseToken", purchase.getPurchaseToken());
            call.resolve(answer);
        } else if (purchase != null && purchase.getPurchaseState() == Purchase.PurchaseState.PENDING) {
            answer.put("pending", true);
            call.resolve(answer);
        } else if (code == BillingClient.BillingResponseCode.USER_CANCELED || code == BillingClient.BillingResponseCode.OK) {
            call.resolve(answer);
        } else {
            call.reject(result.getDebugMessage(), "FAILED");
        }
    }

    @PluginMethod
    public void restore(PluginCall call) {
        String productId = call.getString("productId", "quidey_pro");
        connected(call, () -> client.queryPurchasesAsync(
            QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.SUBS).build(),
            (result, purchases) -> {
                JSArray list = new JSArray();
                if (result.getResponseCode() == BillingClient.BillingResponseCode.OK) {
                    for (Purchase purchase : purchases) {
                        if (purchase.getPurchaseState() != Purchase.PurchaseState.PURCHASED) continue;
                        if (!purchase.getProducts().contains(productId)) continue;
                        JSObject item = new JSObject();
                        item.put("purchaseToken", purchase.getPurchaseToken());
                        // ms since the epoch: of several on the phone, the web side replaces the latest
                        item.put("purchaseTime", purchase.getPurchaseTime());
                        list.put(item);
                    }
                }
                JSObject answer = new JSObject();
                answer.put("purchases", list);
                call.resolve(answer);
            }));
    }

    @PluginMethod
    public void manage(PluginCall call) {
        String productId = call.getString("productId", "quidey_pro");
        Uri uri = Uri.parse("https://play.google.com/store/account/subscriptions?sku=" + productId + "&package=" + getContext().getPackageName());
        Intent intent = new Intent(Intent.ACTION_VIEW, uri);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }
}
