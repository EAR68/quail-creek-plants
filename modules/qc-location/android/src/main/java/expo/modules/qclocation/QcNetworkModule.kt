package expo.modules.qclocation

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class QcNetworkModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("QcNetwork")

    // Drops pooled connections so a retry can't reuse a dead one (VC54-07).
    Function("evictConnections") {
      QcNetwork.evictConnections()
    }
  }
}
