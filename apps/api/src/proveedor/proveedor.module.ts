import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfiguracionModule } from '../configuracion/configuracion.module.js';
import { Pedido } from '../pedidos/pedido.entity.js';
import { ProveedorController } from './proveedor.controller.js';
import { ProveedorService } from './proveedor.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Pedido]), ConfiguracionModule], // método de entrega
  controllers: [ProveedorController],
  providers: [ProveedorService],
})
export class ProveedorModule {}
