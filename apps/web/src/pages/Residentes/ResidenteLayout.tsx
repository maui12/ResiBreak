import AppLayout from '../../components/AppLayout/AppLayout';
import { MENU_RESIDENTE, RUTA_CONFIRMAR_RECEPCION } from '../../constants/menus';
import { obtenerReglasResidente } from '../../services/residente.service';
import { useCarga } from '../../utils/useCarga';
import './Residente.css';

function ResidenteLayout() {
  // Si la administración no pide confirmar la recepción (método de entrega), se quita esa opción.
  const { datos: reglas } = useCarga('reglas-residente', obtenerReglasResidente);
  const menu =
    reglas?.confirmarRecepcion === false
      ? { ...MENU_RESIDENTE, opciones: MENU_RESIDENTE.opciones.filter((o) => o.ruta !== RUTA_CONFIRMAR_RECEPCION) }
      : MENU_RESIDENTE;
  return <AppLayout menu={menu} />;
}

export default ResidenteLayout;
