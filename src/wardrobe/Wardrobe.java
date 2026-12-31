package uglycraft.wardrobe;

import cpw.mods.fml.common.Mod;
import cpw.mods.fml.common.FMLCommonHandler;
import cpw.mods.fml.common.event.FMLInitializationEvent;
import cpw.mods.fml.common.eventhandler.SubscribeEvent;
import cpw.mods.fml.common.gameevent.TickEvent;
import com.mojang.authlib.minecraft.MinecraftProfileTexture.Type;

import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.util.Map;

/** Client-only local textures for the two legacy Forge branches. No network handlers. */
@Mod(modid="uglywardrobe", name="UglyCraft Wardrobe", version="1.2", acceptedMinecraftVersions="[1.7.10]", acceptableRemoteVersions="*")
public final class Wardrobe {
    private static final boolean LEGACY = true;
    private static final boolean CAPE = Boolean.getBoolean("uglycraft.cape");
    private static final boolean SLIM = Boolean.getBoolean("uglycraft.slim");
    private Object client, skin, cloak;
    private Method setTexture, getInfo;
    private Field playerField, textureMap, model;
    private boolean failed;

    @Mod.EventHandler
    public void start(FMLInitializationEvent event) {
        if (!event.getSide().isClient() || !Boolean.getBoolean("uglycraft.wardrobe")) return;
        try {
            Class<?> mc = Class.forName("net.minecraft.client.Minecraft");
            Class<?> player = Class.forName("net.minecraft.client.entity.AbstractClientPlayer");
            Class<?> texture = Class.forName("net.minecraft.util.ResourceLocation");
            client = mc.getMethod("func_71410_x").invoke(null);
            playerField = mc.getField("field_71439_g");
            skin = texture.getConstructor(String.class).newInstance("uglycraft:skin.png");
            cloak = texture.getConstructor(String.class).newInstance("uglycraft:cape.png");
            if (LEGACY) {
                setTexture = player.getMethod("func_152121_a", Type.class, texture);
            } else {
                getInfo = player.getDeclaredMethod("func_175155_b");
                getInfo.setAccessible(true);
                textureMap = getInfo.getReturnType().getDeclaredField("field_187107_a");
                textureMap.setAccessible(true);
                model = getInfo.getReturnType().getDeclaredField("field_178863_g");
                model.setAccessible(true);
            }
            FMLCommonHandler.instance().bus().register(this);
            System.out.println("UglyCraft wardrobe ready");
        } catch (ReflectiveOperationException e) {
            System.err.println("UglyCraft wardrobe initialization failed: "+e);
        }
    }

    @SubscribeEvent
    @SuppressWarnings("unchecked")
    public void tick(TickEvent.ClientTickEvent event) {
        if (failed || event.phase != TickEvent.Phase.END) return;
        try {
            Object player = playerField.get(client);
            if (player == null) return;
            if (LEGACY) {
                setTexture.invoke(player, Type.SKIN, skin);
                if (CAPE) setTexture.invoke(player, Type.CAPE, cloak);
            } else {
                Object info = getInfo.invoke(player);
                if (info == null) return;
                Map<Type,Object> textures = (Map<Type,Object>)textureMap.get(info);
                textures.put(Type.SKIN, skin);
                model.set(info, SLIM ? "slim" : "default");
                if (CAPE) textures.put(Type.CAPE, cloak);
            }
        } catch (ReflectiveOperationException e) {
            failed = true;
            System.err.println("UglyCraft wardrobe update failed: "+e);
        }
    }
}
