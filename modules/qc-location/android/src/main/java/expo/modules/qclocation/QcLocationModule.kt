package expo.modules.qclocation

import android.annotation.SuppressLint
import android.content.Context
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.coroutines.resume
import kotlinx.coroutines.suspendCancellableCoroutine

private const val FRESH_MS = 60_000L
private const val UPDATE_WAIT_MS = 5_000L

class QcLocationModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("QcLocation")

    AsyncFunction("readDeviceFix") Coroutine { ->
      readDeviceFix()?.let { location ->
        mapOf(
          "latitude" to location.latitude,
          "longitude" to location.longitude,
          "ageMs" to ageMs(location),
          "provider" to (location.provider ?: "unknown"),
        )
      }
    }
  }

  private fun manager(): LocationManager? {
    val context = appContext.reactContext ?: return null
    return context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
  }

  @SuppressLint("MissingPermission")
  private suspend fun readDeviceFix(): Location? {
    val manager = manager() ?: return null
    val known = freshest(manager)
    if (known != null && ageMs(known) <= FRESH_MS) return known
    val update = requestUpdate(manager)
    if (update != null) return update
    return null
  }

  @SuppressLint("MissingPermission")
  private fun freshest(manager: LocationManager): Location? {
    var best: Location? = null
    for (provider in knownProviders()) {
      val location = try {
        manager.getLastKnownLocation(provider)
      } catch (_: SecurityException) {
        null
      } catch (_: IllegalArgumentException) {
        null
      } ?: continue
      if (best == null || location.time > best.time) best = location
    }
    return best
  }

  @SuppressLint("MissingPermission")
  private suspend fun requestUpdate(manager: LocationManager): Location? =
    suspendCancellableCoroutine { cont ->
      val done = AtomicBoolean(false)
      val handler = Handler(Looper.getMainLooper())
      var timeout: Runnable? = null
      val listener = object : LocationListener {
        override fun onLocationChanged(location: Location) {
          if (!done.compareAndSet(false, true)) return
          timeout?.let { handler.removeCallbacks(it) }
          runCatching { manager.removeUpdates(this) }
          cont.resume(location)
        }
      }
      timeout = Runnable {
        if (!done.compareAndSet(false, true)) return@Runnable
        runCatching { manager.removeUpdates(listener) }
        cont.resume(null)
      }
      cont.invokeOnCancellation {
        if (done.compareAndSet(false, true)) {
          timeout?.let { handler.removeCallbacks(it) }
          runCatching { manager.removeUpdates(listener) }
        }
      }
      var requested = 0
      for (provider in enabledProviders(manager)) {
        if (done.get()) break
        try {
          manager.requestLocationUpdates(provider, 0L, 0f, listener, Looper.getMainLooper())
          requested += 1
        } catch (_: SecurityException) {
          // This provider is not readable. Try the next one.
        } catch (_: IllegalArgumentException) {
          // This image has no provider by that name.
        }
      }
      if (done.get()) return@suspendCancellableCoroutine
      if (requested == 0) {
        if (done.compareAndSet(false, true)) cont.resume(null)
        return@suspendCancellableCoroutine
      }
      handler.postDelayed(timeout, UPDATE_WAIT_MS)
    }

  private fun knownProviders(): List<String> {
    val names = mutableListOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER, LocationManager.PASSIVE_PROVIDER)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) names.add(LocationManager.FUSED_PROVIDER)
    return names
  }

  private fun enabledProviders(manager: LocationManager): List<String> {
    return knownProviders().filter { provider ->
      provider != LocationManager.PASSIVE_PROVIDER && runCatching { manager.isProviderEnabled(provider) }.getOrDefault(false)
    }
  }

  private fun ageMs(location: Location): Long {
    return (System.currentTimeMillis() - location.time).coerceAtLeast(0)
  }
}
