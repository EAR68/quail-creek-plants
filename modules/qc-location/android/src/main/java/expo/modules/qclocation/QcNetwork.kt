package expo.modules.qclocation

import android.content.Context
import com.facebook.react.modules.network.OkHttpClientFactory
import com.facebook.react.modules.network.OkHttpClientProvider
import java.util.concurrent.TimeUnit
import okhttp3.ConnectionPool
import okhttp3.OkHttpClient

/**
 * One connection pool for React Native's fetch, so the app can drop a dead
 * pooled connection (VC54-07). After a TCP stall clears on the same interface,
 * OkHttp kept handing admin RPCs a dead HTTP/2 connection until the network
 * changed. Two fixes: HTTP/2 pings close a connection whose peer stopped
 * answering, and evictConnections() empties the pool before a retry.
 */
object QcNetwork {
  private const val PING_SECONDS = 10L
  val pool: ConnectionPool = ConnectionPool()

  fun install(context: Context) {
    val app = context.applicationContext
    OkHttpClientProvider.setOkHttpClientFactory(OkHttpClientFactory {
      OkHttpClientProvider.createClientBuilder(app)
        .connectionPool(pool)
        .pingInterval(PING_SECONDS, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .build()
    })
  }

  /** Closes every idle pooled connection; the next request opens a fresh one. */
  fun evictConnections(): Int {
    val before = pool.connectionCount()
    pool.evictAll()
    return before
  }
}
