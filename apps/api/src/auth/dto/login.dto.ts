import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { normalizarRut } from '../../common/rut.js';
import { EsRut } from '../../common/validators.js';
import { LARGO_MINIMO_CLAVE } from './usuario.dto.js';

const aRut = ({ value }: { value: unknown }) => (typeof value === 'string' ? normalizarRut(value) : value);

export class LoginDto {
  @Transform(aRut)
  @EsRut()
  rut: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(72) // bcrypt ignora lo que pase de 72 bytes
  password: string;
}

/** "¿Olvidaste tu contraseña?" */
export class OlvideClaveDto {
  @Transform(aRut)
  @EsRut()
  rut: string;
}

/** "Mi cuenta": cambiar el correo propio. Se pide la contraseña actual (el correo sirve para recuperarla). */
export class ActualizarMiCuentaDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail({}, { message: 'Escribe un correo válido' })
  @MaxLength(254)
  email: string;

  @IsString()
  @IsNotEmpty({ message: 'Ingresa tu contraseña actual' })
  @MaxLength(72)
  claveActual: string;
}

export class CambiarClaveDto {
  /** Obligatoria, salvo justo después de entrar con una contraseña temporal. */
  @IsOptional()
  @IsString()
  @MaxLength(72)
  claveActual?: string;

  @IsString()
  @MinLength(LARGO_MINIMO_CLAVE, { message: `La contraseña debe tener al menos ${LARGO_MINIMO_CLAVE} caracteres` })
  @MaxLength(72, { message: 'La contraseña puede tener como máximo 72 caracteres' })
  claveNueva: string;
}
