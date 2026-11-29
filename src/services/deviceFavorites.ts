import AsyncStorage from "@react-native-async-storage/async-storage";

import { createFavoritesStore } from "@/services/favoritesStore";

export const deviceFavorites = createFavoritesStore(AsyncStorage);
